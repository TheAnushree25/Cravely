import { prisma } from "@/lib/db";
import { logActivity } from "@/modules/activity/service";
import { enqueue } from "@/modules/jobs/outbox";
import { refreshBranchEta } from "@/modules/kitchen/service";
import { amountsOf } from "@/modules/orders/pricing";
import { AppError } from "@/modules/shared/errors";
import { withIdempotency } from "@/modules/shared/idempotency";
import { approve } from "@/modules/staff/pin";
import { METHODS, billView, priceBill } from "./bill";
import { openShiftFor } from "./drawer";
import { allocateInvoiceNo } from "./fiscal";

// Takes the money for a bill: one transaction gives out the bill number, books the payment,
// reserves the stock and sends the ticket to the kitchen. `key` makes a second tap, or a
// retry after a lost answer, give back the first sale.
export async function charge({ gate, tenant, branch, body, key }) {
  const method = body.paymentMethod;
  if (!METHODS.includes(method)) throw new AppError("Choose how the guest pays.");
  if (!Array.isArray(body.lines) || !body.lines.length) throw new AppError("Add something to the bill first.");
  const ask = { gate, tenant, branch, body };

  // The PIN is checked before the sale starts, so a wrong one is counted whatever happens next.
  const draft = await priceBill(prisma, ask);
  const approver = draft.needsApproval
    ? await approve({ gate, branchId: branch.id, cap: "till.discount.over", approverId: body.approverId, pin: body.pin }) : null;

  const payload = { branchId: branch.id, method, lines: body.lines, total: body.total, discountPct: body.discountPct || 0, discountCode: body.discountCode || "", customerPhone: body.customerPhone || "" };
  return withIdempotency({ tenantId: tenant.id, scope: "pos", actorKey: gate.staff.id, operation: "sale", key, payload }, async (tx) => {
    const outlet = await tx.branch.update({ where: { id: branch.id }, data: { rev: { increment: 1 }, orderSeq: { increment: 1 } } }); // also the lock every sale here waits for
    const shift = await openShiftFor(tx, branch.id);
    if (!shift) throw new AppError("Open the till before you take a payment.", 409, { code: "SHIFT_CLOSED" });
    const bill = await priceBill(tx, { ...ask, branch: outlet });
    if (bill.codeError || bill.lines.some((l) => l.problem) || bill.amounts.total !== body.total) {
      throw new AppError(bill.codeError || "Something on this bill changed. Check it and charge again.", 409, { code: "REVIEW", bill: billView(bill) });
    }
    if (bill.needsApproval && !approver) throw new AppError("A manager has to approve this discount.", 403, { needsApproval: "till.discount.over" });

    const goods = new Map();
    for (const l of bill.lines) if (l.type === "merch") goods.set(l.id, (goods.get(l.id) || 0) + l.qty);
    for (const [id, qty] of [...goods].sort(([a], [b]) => a.localeCompare(b))) {
      const taken = await tx.item.updateMany({ where: { id, tenantId: tenant.id, OR: [{ stockQty: null }, { stockQty: { gte: qty } }] }, data: { stockQty: { decrement: qty } } });
      if (!taken.count) throw new AppError("There isn't enough of one item left. Check the bill.", 409, { code: "REVIEW", bill: billView(bill) });
    }

    const now = new Date();
    const forKitchen = bill.lines.some((l) => l.type !== "merch");
    const points = bill.customer ? Math.floor((bill.amounts.subtotal * (tenant.loyaltyEarnRate ?? 10)) / 100) : 0;
    const order = await tx.order.create({ data: {
      tenantId: tenant.id, branchId: branch.id, staffId: gate.staff.id, userId: bill.customer?.id || gate.staff.id, shiftId: shift.id,
      source: "pos", fulfilment: "pickup", orderNo: `${outlet.orderPrefix || outlet.code}-${String(outlet.orderSeq).padStart(4, "0")}`,
      invoiceNo: await allocateInvoiceNo(tx, { tenantId: tenant.id, branchId: branch.id, now }),
      payment: method, paymentMethod: method, paymentStatus: "paid", paidAt: now,
      status: forKitchen ? "placed" : "completed", completedAt: forKitchen ? null : now,
      ...amountsOf(bill.amounts), pricingVersion: bill.version, discountCode: bill.promo?.code || null, manualDiscountPct: bill.discountPct || 0, approvedBy: approver?.id || null, pointsEarned: points,
      items: { create: bill.lines.map((l) => ({
        itemId: l.id, name: l.name, size: l.size, milk: l.milk, unit: l.unit, unitPaise: l.unit * 100, qty: l.qty, note: l.note, caffeine: l.caffeine ?? null, prepSecondsSnapshot: (l.prepMins || 8) * 60,
      })) },
    } });
    await tx.orderEvent.create({ data: {
      orderId: order.id, version: order.version, tenantId: tenant.id, branchId: branch.id, type: "paid", actorId: gate.staff.id, publicPayload: JSON.stringify({ status: order.status, paymentStatus: "paid" }),
    } });
    if (points > 0) {
      await tx.user.update({ where: { id: bill.customer.id }, data: { points: { increment: points } } });
      await tx.pointsEntry.create({ data: { tenantId: tenant.id, orderId: order.id, userId: bill.customer.id, delta: points, reason: "sale" } });
    }
    if (bill.customer) await enqueue(tx, { tenantId: tenant.id, cause: `order.paid:${order.id}`, type: "order.notify", payload: { orderId: order.id, notifyBuyer: true } });
    if (bill.discountPct) {
      await logActivity({ tx, gate, branchId: branch.id, action: "pos.discount", target: order.invoiceNo, meta: { percent: bill.discountPct, amount: bill.amounts.discount, ...(approver ? { approvedBy: approver.name } : {}) } });
    }
    await refreshBranchEta(tx, branch.id);
    return { id: order.id, orderNo: order.orderNo, invoiceNo: order.invoiceNo, total: order.total, method, points, customer: bill.customer?.name || "" };
  });
}

const recent = (o) => ({
  id: o.id, invoiceNo: o.invoiceNo || o.orderNo || "", orderNo: o.orderNo || "", at: o.createdAt, total: o.total, method: o.paymentMethod || o.payment, voided: !!o.voidedAt || o.status === "cancelled",
  items: o.items.map((i) => `${i.qty} × ${i.name}`).join(", "),
});

// The last bills of this outlet, or the ones a guest is asking about: by number or phone.
export async function findBills({ tenant, branch, q }) {
  const digits = q.replace(/\D/g, "");
  const orders = await prisma.order.findMany({
    where: {
      tenantId: tenant.id, branchId: branch.id, source: "pos",
      ...(q ? { OR: [{ invoiceNo: { contains: q, mode: "insensitive" } }, { orderNo: { contains: q, mode: "insensitive" } }, ...(digits.length >= 4 ? [{ user: { role: "customer", phone: { contains: digits } } }] : [])] } : {}),
    },
    orderBy: { createdAt: "desc" }, take: 12, include: { items: { select: { name: true, qty: true } } },
  });
  return orders.map(recent);
}
