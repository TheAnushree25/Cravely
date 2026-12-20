import { prisma } from "@/lib/db";
import { inScope } from "@/modules/access/guard";
import { can } from "@/modules/access/rules";
import { logActivity } from "@/modules/activity/service";
import { refreshBranchEta } from "@/modules/kitchen/service";
import { reverseOrder } from "@/modules/orders/reverse";
import { AppError, notFound, text } from "@/modules/shared/errors";
import { bumpRev } from "@/modules/shared/live";
import { approve } from "@/modules/staff/pin";
import { openShiftFor, recordMove } from "./drawer";

// Takes a bill back. The bill itself stays as it was printed; the money that goes back is an
// entry of its own, on the day and the shift it leaves. Giving it to the guest is up to the
// person at the till: nothing here talks to a bank.
export async function voidBill({ gate, orderId, reason, approverId, pin }) {
  const why = text(reason, 160);
  if (!why) throw new AppError("Say why this bill is void.");
  const order = await prisma.order.findFirst({ where: { id: String(orderId), tenantId: gate.tenantId, source: "pos" } });
  if (!order || !inScope(gate, order.branchId)) throw notFound("That bill");
  if (order.voidedAt || order.status === "cancelled") throw new AppError("This bill is already void.", 409);
  const approver = can(gate.staff.role, "till.void") ? null : await approve({ gate, branchId: order.branchId, cap: "till.void", approverId, pin });

  return prisma.$transaction(async (tx) => {
    await bumpRev(tx, order.branchId);
    const method = order.paymentMethod || order.payment;
    const shift = order.branchId ? await openShiftFor(tx, order.branchId) : null;
    if (method === "cash" && order.total > 0 && !shift) throw new AppError("Open the till first: the cash for this bill comes out of the drawer.", 409, { code: "SHIFT_CLOSED" });
    const now = new Date();
    const won = await tx.order.updateMany({
      where: { id: order.id, version: order.version, voidedAt: null, status: { not: "cancelled" } },
      data: { status: "cancelled", cancelledAt: now, cancelReason: why, voidedAt: now, voidReason: why, voidedBy: gate.staff.id, ...(approver ? { approvedBy: approver.id } : {}), version: { increment: 1 } },
    });
    if (!won.count) throw new AppError("This bill just changed. Take another look.", 409);
    await tx.orderEvent.create({ data: {
      orderId: order.id, version: order.version + 1, tenantId: order.tenantId, branchId: order.branchId, type: "voided", actorId: gate.staff.id, publicPayload: JSON.stringify({ status: "cancelled" }),
    } });
    await reverseOrder(tx, order, { actorId: gate.staff.id, reason: "void" });
    if (order.paymentStatus === "paid" && order.total > 0 && order.branchId) {
      await recordMove(tx, { gate, branchId: order.branchId, shift, orderId: order.id, kind: "void", method, amountPaise: -(order.totalPaise ?? order.total * 100), reason: why, approver, now });
    }
    if (order.branchId) await refreshBranchEta(tx, order.branchId);
    await logActivity({ tx, gate, branchId: order.branchId, action: "pos.void", target: order.invoiceNo || order.id, meta: { reason: why, amount: order.total, method, ...(approver ? { approvedBy: approver.name } : {}) } });
    return { id: order.id, method, total: order.total };
  }, { timeout: 15_000 });
}
