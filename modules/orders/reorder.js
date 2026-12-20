import { prisma } from "@/lib/db";
import { resolveUnitPrice } from "@/lib/menu";
import { substitutesFor } from "@/lib/foodIntel";
import { AppError, notFound } from "@/modules/shared/errors";
import { fingerprint, withIdempotency } from "@/modules/shared/idempotency";
import { branchCatalogue } from "@/modules/menu/catalogue";
import { bagFor, stockLeft } from "@/modules/menu/merch";
import { bagLimit, getOrCreateCart } from "./cart";

// Free items that came with a reward are saved as an extra line at ₹0. The reward is spent.
export const isRewardLine = (line) => line.unit === 0 && / \(reward\)$/.test(line.name);

// What ordering the same again would put in the bags today, line by line. Pure, so the
// preview the guest sees and the change that follows come from the same calculation.
//   lines      the old order's lines
//   catalogue  everything at this outlet, hidden items included
//   inBags     lines already waiting in the bags ([] when they are replaced)
export function planReorder({ lines, catalogue, inBags = [], limit = 10 }) {
  const byId = new Map(catalogue.map((i) => [i.id, i]));
  const taken = inBags.map((l) => ({ itemId: l.itemId, size: l.size, qty: l.qty }));
  const held = (itemId, size) => taken.filter((t) => t.itemId === itemId && (size === undefined || t.size === size)).reduce((s, t) => s + t.qty, 0);

  return lines.filter((l) => !isRewardLine(l)).map((l) => {
    const item = byId.get(l.itemId);
    const base = { itemId: l.itemId, name: l.name, size: l.size, milk: l.milk || "", wanted: l.qty, was: l.unit, now: null, qty: 0, bag: bagFor(item) };
    const miss = (why, swap = true) => ({ ...base, why, swaps: swap && item ? substitutesFor(item, catalogue).map(offer) : [] });

    if (!item || !item.live) return miss("No longer on the menu");
    if (item.listed === false) return miss("Not sold at this outlet");
    if (!item.available) return miss("Sold out right now");
    const option = resolveUnitPrice(item, l.size, l.milk);
    if (option.size !== l.size) return miss(`${l.size} is no longer offered`);
    if ((option.milk || "") !== base.milk) return miss(`${l.milk} is no longer offered`);

    const left = stockLeft(item);
    const shelf = left === null ? Infinity : left - held(item.id);
    const room = limit - held(item.id, l.size);
    const qty = Math.max(0, Math.min(l.qty, shelf, room));
    if (!qty) return shelf <= 0 ? miss("Sold out right now") : miss(`Your bag already has ${limit}, the most you can order`, false);
    taken.push({ itemId: item.id, size: l.size, qty });
    const why = qty === l.qty ? null : shelf < room ? `Only ${qty} left` : `You can order ${limit} at most`;
    return { ...base, now: option.unit, qty, why, swaps: [] };
  });
}

const offer = (i) => ({ id: i.id, name: i.name, img: i.img, price: i.sizes?.[0]?.price ?? i.price });

async function ownedOrder(db, { tenantId, userId, orderId }) {
  const order = await db.order.findFirst({ where: { id: String(orderId), tenantId, userId }, include: { items: { orderBy: { id: "asc" } } } });
  if (!order) throw notFound("That order");
  return order;
}

async function look(db, { tenant, branch, userId, orderId, deviceKey, replace }) {
  const order = await ownedOrder(db, { tenantId: tenant.id, userId, orderId });
  const catalogue = await branchCatalogue({ tenantId: tenant.id, branchId: branch.id, includeHidden: true, db });
  const open = (bag) => getOrCreateCart({ tenantId: tenant.id, branchId: branch.id, deviceKey, userId, bag, db });
  const bags = { food: await open("food"), shop: await open("shop") };
  const plan = planReorder({ lines: order.items, catalogue, inBags: replace ? [] : [...bags.food.lines, ...bags.shop.lines], limit: bagLimit(tenant) });
  const used = ["food", "shop"].filter((bag) => plan.some((l) => l.qty && l.bag === bag));
  // The guest agrees to exactly this: these lines at these prices, in bags in this state.
  const agreed = plan.map((l) => [l.itemId, l.size, l.milk, l.qty, l.now, l.why]);
  const confirmation = fingerprint({ userId, orderId: order.id, branchId: branch.id, replace, agreed, bags: [bags.food, bags.shop].map((b) => [b.id, b.version]) });
  return { plan, bags, used, confirmation };
}

// inBag: how many things are already waiting in the bags this order would go into.
const preview = ({ plan, bags, used, confirmation }, branch) => ({
  branch: branch.name, lines: plan, confirmation,
  inBag: used.flatMap((bag) => bags[bag].lines).reduce((s, l) => s + l.qty, 0),
});

export async function previewReorder(input) {
  return preview(await look(prisma, input), input.branch);
}

// Puts the agreed lines in the bags. Sent twice, it happens once; if the menu, a price or a
// bag moved since the preview, nothing changes and the guest sees the new version first.
export async function commitReorder({ confirmation, ...input }) {
  const { tenant, branch, userId, orderId, replace } = input;
  if (typeof confirmation !== "string" || !confirmation) throw new AppError("Look at the items first, then add them.");
  return withIdempotency({
    tenantId: tenant.id, scope: "bag", actorKey: userId, operation: "reorder", key: confirmation, payload: { orderId, replace },
  }, async (tx) => {
    const fresh = await look(tx, input);
    if (fresh.confirmation !== confirmation) {
      throw new AppError("Something changed while you were looking. Here is the latest.", 409, { code: "REVIEW_REQUIRED", preview: preview(fresh, branch) });
    }
    if (!fresh.used.length) throw new AppError("None of these can be ordered right now.", 409);
    for (const bag of fresh.used) {
      const cart = fresh.bags[bag];
      const claimed = await tx.cart.updateMany({
        where: { id: cart.id, version: cart.version }, data: { version: { increment: 1 }, ...(replace && { note: "" }) },
      });
      if (!claimed.count) throw new AppError("Your bag changed. Please try again.", 409);
      if (replace) await tx.cartLine.deleteMany({ where: { cartId: cart.id } });
      for (const l of fresh.plan.filter((p) => p.qty && p.bag === bag)) {
        await tx.cartLine.upsert({
          where: { cartId_itemId_size_milk: { cartId: cart.id, itemId: l.itemId, size: l.size, milk: l.milk } },
          update: { qty: { increment: l.qty } },
          create: { cartId: cart.id, itemId: l.itemId, size: l.size, milk: l.milk, qty: l.qty },
        });
      }
    }
    const missed = fresh.plan.filter((l) => l.why).map(({ name, size, wanted, qty, why, swaps }) => ({ name, size, wanted, qty, why, swaps }));
    return { added: fresh.plan.reduce((s, l) => s + l.qty, 0), bags: fresh.used, missed };
  });
}
