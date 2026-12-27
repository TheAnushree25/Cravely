import { takesMilk } from "@/lib/foodIntel";
import { MILK_OPTIONS, resolveUnitPrice } from "@/lib/menu";
import { normalizePhone } from "@/lib/otp";
import { can } from "@/modules/access/rules";
import { branchCatalogue } from "@/modules/menu/catalogue";
import { priceAtlasV1 } from "@/modules/orders/pricing";
import { AppError, text, wholeNumber } from "@/modules/shared/errors";

export const METHODS = ["cash", "upi", "card", "other"];

function wanted(lines) {
  if (!Array.isArray(lines) || lines.length > 100) throw new AppError("Check the items on this bill.");
  return lines.map((l) => {
    const qty = wholeNumber(l?.qty, { min: 1, max: 50 });
    if (!l?.id || typeof l.id !== "string" || qty === null) throw new AppError("Check the items and quantities.");
    return { id: l.id, qty, size: text(l.size, 60), milk: text(l.milk, 60), note: text(l.note, 140), name: text(l.name, 120) };
  });
}

// The whole bill worked out from today's menu: never from prices the till remembers. A line
// that can't be sold stays on the bill with its `problem`, so the person can fix it.
export async function priceBill(db, { gate, tenant, branch, body }) {
  const menu = await branchCatalogue({ tenantId: tenant.id, branchId: branch.id, db });
  const asked = wanted(body.lines);
  const lines = asked.map((l) => {
    const item = menu.find((i) => i.id === l.id);
    if (!item?.available) return { ...l, name: item?.name || l.name || "This item", unit: 0, problem: "Sold out or off the menu" };
    const option = resolveUnitPrice(item, l.size, l.milk);
    const line = { ...l, name: item.name, size: option.size, milk: option.milk, unit: option.unit, type: item.type, prepMins: item.prepMins, caffeine: item.caffeine };
    if ((l.size && l.size !== option.size) || (l.milk && l.milk !== option.milk)) return { ...line, problem: "This size or milk is no longer offered" };
    const count = asked.filter((x) => x.id === l.id).reduce((sum, x) => sum + x.qty, 0);
    if (item.type === "merch" && item.stockQty != null && item.stockQty < count) return { ...line, problem: item.stockQty ? `Only ${item.stockQty} left` : "Sold out" };
    return line;
  });

  const code = text(body.discountCode, 40).toUpperCase().replace(/\s+/g, "");
  const pct = wholeNumber(body.discountPct ?? 0, { min: 0, max: 100 });
  if (pct === null) throw new AppError("A discount is a whole number from 0 to 100.");
  if (code && pct) throw new AppError("Use an offer code or a discount, not both.");
  const promo = code ? await db.discount.findFirst({ where: { tenantId: tenant.id, code, active: true } }) : null;
  const subtotal = lines.reduce((sum, l) => sum + (l.problem ? 0 : l.unit * l.qty), 0);
  const discountRupees = Math.round((subtotal * (promo?.percent || pct)) / 100);
  const { version, ...amounts } = priceAtlasV1({ lines: lines.filter((l) => !l.problem), source: "pos", gstRatePct: tenant.gstRate ?? 5, discountRupees });

  const phone = normalizePhone(body.customerPhone);
  const customer = phone ? await db.user.findFirst({ where: { tenantId: tenant.id, phone, role: "customer" }, select: { id: true, name: true, points: true } }) : null;
  const limit = tenant.cashierDiscountMax ?? 10;
  return {
    lines, amounts, version, promo, discountPct: pct, customer,
    codeError: code && !promo ? "That offer code doesn't work." : "",
    customerError: body.customerPhone && !phone ? "Check the mobile number." : phone && !customer ? "No guest with this number yet." : "",
    needsApproval: pct > limit && !can(gate.staff.role, "till.discount.over"),
    discountLimit: limit,
  };
}

// What the till screen gets to see of it.
export const billView = (bill) => ({
  lines: bill.lines.map(({ id, name, qty, size, milk, note, unit, problem }) => ({ id, name, qty, size, milk: milk || "", note, unit, problem: problem || "" })),
  subtotal: bill.amounts.subtotal, discount: bill.amounts.discount, tax: bill.amounts.tax, total: bill.amounts.total,
  customer: bill.customer && { name: bill.customer.name || "Guest", points: bill.customer.points },
  code: bill.promo?.code || "", codeError: bill.codeError, customerError: bill.customerError,
  needsApproval: bill.needsApproval, discountLimit: bill.discountLimit,
});

// The till's menu: only what a button needs.
export async function tillMenu(db, { tenantId, branchId }) {
  const [items, categories] = await Promise.all([
    branchCatalogue({ tenantId, branchId, db }),
    db.category.findMany({ where: { tenantId }, select: { id: true, label: true }, orderBy: { sort: "asc" } }),
  ]);
  const used = new Set(items.map((i) => i.categoryId));
  return {
    categories: categories.filter((c) => used.has(c.id)),
    items: items.map((i) => ({
      id: i.id, name: i.name, desc: (i.desc || "").slice(0, 160), img: i.img, categoryId: i.categoryId, veg: i.veg, available: i.available && !(i.type === "merch" && i.stockQty === 0),
      price: i.sizes?.length ? Math.min(...i.sizes.map((s) => Number(s.price))) : i.price,
      sizes: (i.sizes || []).map((s) => ({ name: s.name, price: Number(s.price) })), milk: i.type !== "merch" && takesMilk(i),
    })),
    milks: MILK_OPTIONS,
  };
}
