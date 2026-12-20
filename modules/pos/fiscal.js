import { prisma } from "@/lib/db";
import { logActivity } from "@/modules/activity/service";
import { checkGstin } from "@/modules/branches/rules";
import { AppError, text, wholeNumber } from "@/modules/shared/errors";
import { withLock } from "@/modules/shared/live";
import { todayIst } from "@/modules/shared/time";
import { formatInvoiceNo } from "@/lib/posMath";

// A bill number is given out inside the transaction that makes the bill, so a failed sale
// leaves no gap and two tills never get the same one. An outlet with its own prefix counts
// for itself, all others share the café's series. Every new year starts again at 1; year 0
// is a café from before that rule, which goes on counting in its first year.
export async function allocateInvoiceNo(tx, { tenantId, branchId, now = new Date() }) {
  const year = Number(todayIst(now).slice(0, 4));
  const own = await tx.branch.findFirst({ where: { id: branchId, tenantId, invoicePrefix: { not: null } }, select: { id: true } });
  const [book, id] = own ? [tx.branch, own.id] : [tx.tenant, tenantId];
  await book.updateMany({ where: { id, invoiceYear: 0 }, data: { invoiceYear: year } });
  await book.updateMany({ where: { id, invoiceYear: { lt: year } }, data: { invoiceYear: year, invoiceSeq: 0 } });
  const { invoicePrefix, invoiceYear, invoiceSeq } = await book.update({ where: { id }, data: { invoiceSeq: { increment: 1 } } });
  return formatInvoiceNo(invoicePrefix, invoiceYear, invoiceSeq);
}

// What stands at the top and bottom of a bill. An outlet's own details win over the café's.
export const billHead = (cafe, outlet) => ({
  name: cafe.storeName || cafe.name,
  outlet: outlet?.name || "",
  address: outlet?.address || cafe.address || "",
  phone: outlet?.phone || cafe.contactPhone || "",
  gstin: outlet?.gstin || cafe.gstin || "",
  fssai: cafe.fssaiLicense || "",
  footer: outlet?.receiptFooter || "",
});

const CAFE = { gstin: true, gstRate: true, invoicePrefix: true, kotAutoPrint: true, cashierDiscountMax: true, settingsRev: true, posEnabled: true };
const OUTLET = { id: true, name: true, address: true, gstin: true, receiptFooter: true, invoicePrefix: true, settingsRev: true };

export async function readFiscal(gate) {
  const [cafe, outlets] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: gate.tenantId }, select: CAFE }),
    prisma.branch.findMany({ where: { tenantId: gate.tenantId, archived: false, ...(gate.branchIds ? { id: { in: gate.branchIds } } : {}) }, select: OUTLET, orderBy: [{ sort: "asc" }, { createdAt: "asc" }] }),
  ]);
  return { cafe, outlets };
}

function gstin(value) {
  const checked = checkGstin(value);
  if (!checked.ok) throw new AppError(checked.error, 400, { field: "gstin" });
  return checked.value || null;
}

// Bill numbers may have 16 characters at most: 5 for the prefix, 11 for "-2026-00042".
async function prefix(tx, tenantId, value, branchId) {
  const p = text(value, 12).toUpperCase();
  if (!/^[A-Z0-9]{1,5}$/.test(p)) throw new AppError("A bill prefix has 1 to 5 letters or digits, like INV.", 400, { field: "invoicePrefix" });
  const [cafe, outlet] = await Promise.all([
    branchId && tx.tenant.findFirst({ where: { id: tenantId, invoicePrefix: p }, select: { id: true } }),
    tx.branch.findFirst({ where: { tenantId, invoicePrefix: p, ...(branchId ? { id: { not: branchId } } : {}) }, select: { name: true } }),
  ]);
  if (cafe || outlet) throw new AppError(`${p} is already used ${outlet ? `by ${outlet.name}` : "for the whole café"}. Two series with the same prefix would repeat numbers.`, 409, { field: "invoicePrefix" });
  return p;
}

// `branchId` empty = what counts for the whole café. Owner only (the route checks).
export function saveFiscal(gate, { branchId = null, rev, ...body }) {
  return withLock("fiscal", gate.tenantId, async (tx) => {
    const data = {};
    if (body.gstin !== undefined) data.gstin = gstin(body.gstin);
    const table = branchId ? tx.branch : tx.tenant;
    const where = branchId ? { id: branchId, tenantId: gate.tenantId, archived: false } : { id: gate.tenantId };
    const before = await table.findFirst({ where, select: { name: true, invoicePrefix: true } });
    if (!before) throw new AppError("That outlet was not found.", 404);

    if (body.invoicePrefix !== undefined && text(body.invoicePrefix, 12).toUpperCase() !== (before.invoicePrefix || "")) {
      // Back to the café's own series is allowed: its numbers simply go on.
      data.invoicePrefix = branchId && !text(body.invoicePrefix) ? null : await prefix(tx, gate.tenantId, body.invoicePrefix, branchId);
    }
    if (branchId) {
      if (body.address !== undefined) data.address = text(body.address, 240);
      if (body.receiptFooter !== undefined) data.receiptFooter = text(body.receiptFooter, 160);
    } else {
      if (body.gstRate !== undefined) {
        data.gstRate = wholeNumber(body.gstRate, { min: 0, max: 40 });
        if (data.gstRate === null) throw new AppError("The GST rate is a whole number from 0 to 40.", 400, { field: "gstRate" });
      }
      if (typeof body.kotAutoPrint === "boolean") data.kotAutoPrint = body.kotAutoPrint;
      if (body.cashierDiscountMax !== undefined) {
        data.cashierDiscountMax = wholeNumber(body.cashierDiscountMax, { min: 0, max: 100 });
        if (data.cashierDiscountMax === null) throw new AppError("The discount limit is a whole number from 0 to 100.", 400, { field: "cashierDiscountMax" });
      }
    }
    const saved = await table.updateMany({ where: { ...where, settingsRev: wholeNumber(rev, { fallback: -1 }) }, data: { ...data, settingsRev: { increment: 1 } } });
    if (!saved.count) throw new AppError("Somebody else changed these details. Reload to see them.", 409, { code: "STALE" });
    await logActivity({ tx, gate, branchId, action: "branch.fiscal", target: branchId ? before.name : "Whole café", meta: { changed: Object.keys(data) } });
    return { rev: Number(rev) + 1 };
  });
}
