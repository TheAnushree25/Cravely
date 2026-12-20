import { prisma } from "@/lib/db";
import { requireService } from "@/modules/branches/switches";
import { branchCatalogue } from "@/modules/menu/catalogue";
import { AppError } from "@/modules/shared/errors";
import { serializeCart } from "./cart";
import { priceAtlasV1 } from "./pricing";

export async function previewQuote({ tenant, cart, binding, fulfilment, promo, rewardId, payment, userId, db = prisma }) {
  if (fulfilment && !["pickup", "dinein"].includes(fulfilment)) throw new AppError("Choose pickup or a table.");
  if (fulfilment === "dinein" && !binding) throw new AppError("Scan your table again before ordering.", 409);
  const outlet = await db.branch.findUnique({ where: { id: cart.branchId } });
  const offers = requireService(tenant, outlet, binding ? "dinein" : "pickup");
  if (binding && !offers.qr) throw new AppError("Ordering from the table is switched off right now. Please order at the counter.", 409, { code: "SERVICE_OFF" });
  const serialized = await serializeCart(tenant, cart, db);
  if (!serialized.lines.length) throw new AppError("Your bag is empty.");
  const issues = serialized.lines.filter((l) => !l.available).map((l) => ({ itemId: l.itemId, name: l.name, reason: "unavailable" }));
  const pricedLines = serialized.lines.map((l) => ({ ...l, unit: l.unit }));
  const code = promo ? String(promo).toUpperCase().replace(/\s+/g, "").slice(0, 40) : "";
  const offer = code ? await db.discount.findFirst({ where: { tenantId: tenant.id, code, active: true } }) : null;
  if (code && !offer) throw new AppError("That offer code doesn't work any more. Take it off to go on.", 409, { code: "PROMO" });
  const discount = offer ? Math.round((pricedLines.reduce((s, l) => s + l.unit * l.qty, 0) * offer.percent) / 100) : 0;
  let loyaltyRupees = 0;
  let reward = null;
  if (rewardId) {
    if (!userId) throw new AppError("Sign in to redeem points.", 401);
    reward = await db.reward.findFirst({ where: { id: rewardId, tenantId: tenant.id, active: true } });
    const owner = await db.user.findFirst({ where: { id: userId, tenantId: tenant.id }, select: { points: true } });
    if (!reward || !owner || owner.points < reward.cost) throw new AppError("This reward is no longer available.", 409);
    if (reward.type === "discount") {
      loyaltyRupees = Math.min(reward.amount, pricedLines.reduce((sum, l) => sum + l.qty * l.unit, 0));
    } else {
      const catalogue = await branchCatalogue({ tenantId: tenant.id, branchId: cart.branchId, db });
      const item = catalogue.find(i => i.id === reward.itemId && i.available);
      if (!item) throw new AppError("The reward item is unavailable here.", 409);
      pricedLines.push({ itemId: item.id, name: item.name + " (reward)", qty: 1, size: "Regular", milk: null, unit: 0 });
    }
  }
  const priced = priceAtlasV1({
    lines: pricedLines.map((l) => ({ unit: l.unit, qty: l.qty })),
    gstRatePct: tenant.gstRate ?? 5,
    appRewardPct: tenant.appRewardPct ?? 5,
    source: "app",
    discountRupees: discount, loyaltyRupees,
  });
  return {
    issues,
    lines: pricedLines,
    ...priced, pointsRedeemed: reward?.cost || 0, rewardTitle: reward?.title || null,
    table: binding?.table?.label || null,
    branch: binding?.branch?.name || null,
    payment: payment || "counter",
    fulfilment: binding ? "dinein" : "pickup",
    note: cart.note || "", cartVersion: cart.version,
    promo: offer?.code || null, rewardId: rewardId || null,
  };
}

export async function quoteCart({ tenant, cart, binding, fulfilment, promo, rewardId, payment, userId }) {
  const preview = await previewQuote({ tenant, cart, binding, fulfilment, promo, rewardId, payment, userId });
  const quote = await prisma.quote.create({
    data: {
      tenantId: tenant.id,
      branchId: cart.branchId,
      cartId: cart.id,
      cartVersion: cart.version,
      actorKey: cart.deviceKey,
      payload: JSON.stringify({
        lines: preview.lines, priced: preview, fulfilment: preview.fulfilment,
        promo: preview.promo, rewardId: preview.rewardId, payment, tableId: binding?.tableId || null, bindingId: binding?.id || null, userId: userId || null,
      }),
      totalPaise: preview.totalPaise,
      expiresAt: new Date(Date.now() + 10 * 60_000),
    },
  });
  return { quoteId: quote.id, expiresAt: quote.expiresAt, ...preview };
}
