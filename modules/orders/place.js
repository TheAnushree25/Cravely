import { AppError } from "@/modules/shared/errors";
import { withIdempotency } from "@/modules/shared/idempotency";
import { branchState } from "@/modules/branches/rules";
import { enqueue } from "@/modules/jobs/outbox";
import { settleOrder } from "@/modules/payments/settlement";
import { amountsOf } from "./pricing";
import { previewQuote } from "./quote";

// Turns a reviewed bag into an order. The same quote can only be used once, so a second tap
// or a retry after a lost answer gives back the first order.
export async function placeOrder({ tenant, actor, binding, cart, quoteId, payment, guest, key }) {
  if (typeof quoteId !== "string" || !quoteId || (key && (typeof key !== "string" || key.length > 160))) throw new AppError("Review your bag before ordering.");
  const order = await withIdempotency({
    tenantId: tenant.id, scope: "order", actorKey: cart.deviceKey, operation: "place", key: key || quoteId,
    payload: { quoteId, payment, userId: actor.id, guest },
  }, async tx => {
    const branch = await tx.branch.update({
      where: { id: cart.branchId, tenantId: tenant.id }, data: { orderSeq: { increment: 1 } },
    });
    if (branch.archived || !branchState(branch).accepting) throw new AppError("This outlet is not taking orders.", 409);
    return commitOrder(tx, { tenant, actor, branch, binding, cart, quoteId, payment, guest });
  });
  if (order.total > 0 || order.paymentStatus === "paid") return { order };
  return { order: (await settleOrder({ orderId: order.id, eventId: `free:${order.id}` })).order }; // nothing to pay: the kitchen can start
}

async function commitOrder(tx, { tenant, actor, branch, binding, cart, quoteId, payment, guest }) {
  const quote = await tx.quote.findFirst({ where: { id: quoteId, tenantId: tenant.id, cartId: cart.id } });
  if (!quote || quote.consumedAt || quote.expiresAt < new Date()) throw new AppError("This quote expired. Review the bag again.", 409, { code: "REVIEW_REQUIRED" });
  if (quote.cartVersion !== cart.version) throw new AppError("The bag changed. Review it and try again.", 409, { code: "REVIEW_REQUIRED" });
  if (binding && (binding.expiresAt < new Date() || binding.revokedAt)) throw new AppError("Scan the table again to order.", 409);
  if (binding && !binding.branch) throw new AppError("This table is not assigned to an outlet.", 409);

  const payload = JSON.parse(quote.payload);
  const payAtCounter = payment === "counter" || payment === "cash" || !payment;
  if (guest && !payAtCounter) throw new AppError("Guests pay at the counter.");
  if ((payload.userId || null) !== (guest ? null : actor.id) || (guest && payload.rewardId)) throw new AppError("Please review your bag after signing in.", 409);
  if (payload.bindingId !== (binding?.id || null) || (binding && (binding.branchId !== branch.id || binding.tableId !== payload.tableId))) {
    throw new AppError("This table session changed. Scan again.", 409, { code: "REVIEW_REQUIRED" });
  }

  if (binding) {
    const valid = await tx.tableBinding.findFirst({
      where: { id: binding.id, revokedAt: null, expiresAt: { gt: new Date() },
        table: { active: true, branchId: branch.id, status: { not: "out_of_service" }, bindingEpoch: binding.bindingEpoch, qrVersion: binding.qrVersion } },
    });
    if (!valid) throw new AppError("Scan the table again to order.", 409);
  }
  const claim = await tx.cart.updateMany({
    where: { id: cart.id, version: quote.cartVersion }, data: { version: { increment: 1 }, note: "" },
  });
  const consumed = await tx.quote.updateMany({
    where: { id: quote.id, consumedAt: null, expiresAt: { gt: new Date() } }, data: { consumedAt: new Date() },
  });
  if (!claim.count || !consumed.count) throw new AppError("This bag changed. Review it again.", 409);
  const live = await previewQuote({
    db: tx, userId: actor.id, tenant, cart, binding, fulfilment: payload.fulfilment, promo: payload.promo, rewardId: payload.rewardId, payment,
  });
  if (live.totalPaise !== quote.totalPaise || live.issues.length || live.pointsRedeemed !== payload.priced.pointsRedeemed || JSON.stringify(live.lines) !== JSON.stringify(payload.lines)) {
    throw new AppError("Prices or availability changed. Review the bag again.", 409, { code: "REVIEW_REQUIRED", quote: live });
  }

  const catalogueItems = await tx.item.findMany({
    where: { id: { in: payload.lines.map((l) => l.itemId) }, tenantId: tenant.id },
    select: { id: true, caffeine: true, prepMins: true, type: true, stockQty: true },
  });
  const byItem = Object.fromEntries(catalogueItems.map((i) => [i.id, i]));

  for (const line of [...live.lines].sort((a,b) => a.itemId.localeCompare(b.itemId))) {
    const item = byItem[line.itemId];
    if (item?.type === "merch" && item.stockQty != null) {
      const reserved = await tx.item.updateMany({ where: { id: item.id, stockQty: { gte: line.qty } }, data: { stockQty: { decrement: line.qty } } });
      if (!reserved.count) throw new AppError("Insufficient stock. Review your bag.", 409);
    }
  }
  if (live.pointsRedeemed) {
    const reserved = await tx.user.updateMany({ where: { id: actor.id, points: { gte: live.pointsRedeemed } }, data: { points: { decrement: live.pointsRedeemed } } });
    if (!reserved.count) throw new AppError("You no longer have enough points.", 409);
  }
  const orderNo = `${branch.orderPrefix || branch.code}-${String(branch.orderSeq).padStart(4, "0")}`;
  const created = await tx.order.create({
    data: {
      tenantId: tenant.id,
      userId: actor.id,
      branchId: cart.branchId,
      tableId: binding?.tableId || null,
      tableLabel: binding?.table?.label || null,
      fulfilment: binding ? "dinein" : (payload.fulfilment || "pickup"),
      payment: payAtCounter ? "counter" : "online",
      paymentStatus: "pending",
      status: "placed",
      orderNo,
      kitchenNote: cart.note || "",
      pointsRedeemed: live.pointsRedeemed, rewardTitle: live.rewardTitle,
      ...amountsOf(live),
      discountCode: live.promo,
      pricingVersion: live.version,
      version: 1,
      items: {
        create: payload.lines.map((l) => ({
          itemId: l.itemId, name: l.name, size: l.size, milk: l.milk, unit: l.unit, qty: l.qty, note: l.note || "",
          caffeine: byItem[l.itemId]?.caffeine ?? null,
          prepSecondsSnapshot: (byItem[l.itemId]?.prepMins || 8) * 60,
          unitPaise: (l.unit || 0) * 100,
        })),
      },
    },
    include: { items: true },
  });
  await tx.orderEvent.create({
    data: { orderId: created.id, version: 1, tenantId: tenant.id, branchId: cart.branchId, type: "placed", publicPayload: JSON.stringify({ status: "placed", paymentStatus: "pending" }) },
  });
  if (live.pointsRedeemed) {
    await tx.pointsEntry.create({ data: { tenantId: tenant.id, userId: actor.id, orderId: created.id, delta: -live.pointsRedeemed, reason: "redeem", actorId: actor.id } });
  }
  await tx.cartLine.deleteMany({ where: { cartId: cart.id } });
  await enqueue(tx, { tenantId: tenant.id, cause: `order.placed:${created.id}`, type: "order.notify", payload: { orderId: created.id } });
  return created;
}
