import { prisma } from "@/lib/db";
import { AppError, text, wholeNumber } from "@/modules/shared/errors";
import { branchCatalogue } from "@/modules/menu/catalogue";
import { bagKey, bagOfKey, bagRefusal, isMerch, stockLeft } from "@/modules/menu/merch";
import { resolveUnitPrice } from "@/lib/menu";

const withLines = { lines: { orderBy: { id: "asc" } } };

// The most of one item and size a guest can order at this café.
export const bagLimit = (tenant) => Math.min(20, tenant.cartMaxQty || 10);

// Every phone has two bags at an outlet: food, and shop goods for pickup.
export async function getOrCreateCart({ tenantId, branchId, deviceKey, userId, bag, db = prisma }) {
  if (!deviceKey || deviceKey.includes(".")) throw new AppError("This device is not ready to hold a bag.", 400);
  const key = bagKey(deviceKey, bag);
  return db.cart.upsert({
    where: { tenantId_branchId_deviceKey: { tenantId, branchId, deviceKey: key } },
    update: userId ? { userId } : {},
    create: { tenantId, branchId, deviceKey: key, userId: userId || null },
    include: withLines,
  });
}

export async function patchCart({ tenant, cart, op, line, expectedVersion }) {
  if (expectedVersion !== undefined && expectedVersion !== cart.version) {
    throw new AppError("The bag changed. Review it and try again.", 409, { cart: await serializeCart(tenant, cart) });
  }
  const updated = await prisma.$transaction(async (tx) => {
    const claimed = await tx.cart.updateMany({
      where: { id: cart.id, version: cart.version }, data: { version: { increment: 1 } },
    });
    if (!claimed.count) throw new AppError("Your bag changed. Refresh and try again.", 409);
    return changeLines(tx, tenant, cart, op, line || {});
  });
  return serializeCart(tenant, updated);
}

async function changeLines(tx, tenant, cart, op, line) {
  if (op === "add" || op === "set" || op === "remove") {
    if (typeof line.itemId !== "string" || !line.itemId) throw new AppError("Choose an item first.");
    const qty = op === "remove" ? 0 : wholeNumber(line.qty, { min: op === "add" ? 1 : 0, max: 1000 });
    if (qty === null) throw new AppError("Quantity must be a whole number.");
    if (qty === 0) {
      await tx.cartLine.deleteMany({ where: { cartId: cart.id, itemId: line.itemId, size: text(line.size, 60) || "Regular", milk: text(line.milk, 60) } });
    } else {
      await putLine(tx, tenant, cart, op, line, qty);
    }
  } else if (op === "clear") {
    await tx.cartLine.deleteMany({ where: { cartId: cart.id } });
  } else if (op === "note") {
    await tx.cart.update({ where: { id: cart.id }, data: { note: text(line.note, 200) } });
  } else {
    throw new AppError("Unknown bag action.");
  }
  return tx.cart.findUnique({ where: { id: cart.id }, include: withLines });
}

async function putLine(tx, tenant, cart, op, line, qty) {
  const catalogue = await branchCatalogue({ tenantId: tenant.id, branchId: cart.branchId, db: tx });
  const item = catalogue.find((i) => i.id === line.itemId);
  const lines = await tx.cartLine.findMany({ where: { cartId: cart.id, itemId: line.itemId } });
  const { size, milk, qty: next } = planLine({ item, bag: bagOfKey(cart.deviceKey), lines, op, line, qty, max: bagLimit(tenant) });
  const note = text(line.note, 140);
  await tx.cartLine.upsert({
    where: { cartId_itemId_size_milk: { cartId: cart.id, itemId: item.id, size, milk } },
    update: { qty: next, note },
    create: { cartId: cart.id, itemId: item.id, size, milk, qty: next, note },
  });
}

// What a change makes of one line, or the reason it can't be done.
//   lines  what this bag already holds of the same item
//   max    the most of one item and size this café allows
export function planLine({ item, bag, lines, op, line, qty, max }) {
  if (!item || !item.available) throw new AppError("That item is not available at this outlet.");
  const refusal = bagRefusal(bag, item);
  if (refusal) throw new AppError(refusal, 409, { code: "OTHER_BAG" });

  const size = line.size || item.sizes?.[0]?.name || "Regular";
  const milk = line.milk || "";
  const option = resolveUnitPrice(item, size, milk);
  if (option.size !== size || (option.milk || "") !== milk) throw new AppError("Select an available size and milk option.");

  const mine = lines.find((l) => l.size === size && l.milk === milk);
  const next = op === "add" ? (mine?.qty || 0) + qty : qty;
  const held = (others) => others.filter((l) => l !== mine).reduce((s, l) => s + l.qty, 0);
  if (next + held(lines.filter((l) => l.size === size)) > max) throw new AppError(`You can add at most ${max} of that item and size.`);
  const left = stockLeft(item); // one shelf, whatever the size
  if (left !== null && next + held(lines) > left) throw new AppError(left ? `Only ${left} left in the shop.` : "That one just sold out.", 409);
  return { size, milk, qty: next };
}

// Why a line that is already in the bag can't be ordered now, or null.
export function lineProblem(item, line, priced, bag, wanted) {
  if (!item) return "No longer on the menu";
  if (bagRefusal(bag, item)) return isMerch(item) ? "Shop items now have their own bag" : "This belongs in your food bag";
  if (!item.available) return "Sold out";
  if (priced.size !== line.size) return `${line.size} is no longer offered`;
  if ((priced.milk || "") !== line.milk) return `${line.milk} is no longer offered`;
  const left = stockLeft(item);
  if (left !== null && wanted > left) return left ? `Only ${left} left` : "Sold out";
  return null;
}

export async function serializeCart(tenant, cart, db = prisma) {
  const catalogue = cart.lines.length ? await branchCatalogue({ tenantId: tenant.id, branchId: cart.branchId, db }) : [];
  const byId = Object.fromEntries(catalogue.map((i) => [i.id, i]));
  const bag = bagOfKey(cart.deviceKey);
  const lines = cart.lines.map((l) => {
    const item = byId[l.itemId];
    const priced = item ? resolveUnitPrice(item, l.size, l.milk || null) : { unit: 0 };
    const wanted = cart.lines.filter((o) => o.itemId === l.itemId).reduce((s, o) => s + o.qty, 0);
    const problem = lineProblem(item, l, priced, bag, wanted);
    return {
      id: l.id,
      key: [l.itemId, l.size, l.milk].join("|"),
      itemId: l.itemId,
      name: item?.name || "Item",
      img: item?.img || "",
      size: l.size,
      milk: l.milk || null,
      qty: l.qty,
      note: l.note,
      available: !problem,
      problem,
      unit: priced.unit,
    };
  });
  return { id: cart.id, version: cart.version, branchId: cart.branchId, bag, lines, note: cart.note };
}
