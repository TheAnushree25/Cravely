import { prisma } from "@/lib/db";
import { AppError } from "@/modules/shared/errors";
import { enqueue } from "@/modules/jobs/outbox";
import { bumpRev } from "@/modules/shared/live";
import { refreshBranchEta } from "@/modules/kitchen/service";
import { openShiftFor } from "@/modules/pos/drawer";

// The one place an order becomes paid, whoever says so: the till, the gateway's message
// or the guest's own browser. Money that reached us is never thrown away: when it can't
// pay for the order (too late, twice, wrong amount) it goes on the refund list instead.
//
// → { order, alreadyPaid } and, for money that has to go back, { refund: "late" | "twice" | "amount" }
export async function settleOrder({ orderId, razorpayPaymentId = null, amountPaise = null, currency = "INR", eventId = null, provider = "internal", paymentMethod = null, reference = "", staff = null }) {
  const gateway = provider === "razorpay";
  return prisma.$transaction(async (tx) => {
    const initial = await tx.order.findUnique({ where: { id: orderId }, select: { branchId: true } });
    if (initial?.branchId) await bumpRev(tx, initial.branchId); // also the lock every settlement at this outlet waits for
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) throw new AppError("Order not found.", 404);
    if (gateway && (!razorpayPaymentId || amountPaise == null)) throw new AppError("This payment does not match the order.", 409);

    if (eventId) {
      const inserted = await tx.paymentEvent.createMany({ data: [{ tenantId: order.tenantId, provider, eventId, orderId, payloadRef: razorpayPaymentId || String(reference).slice(0, 80) }], skipDuplicates: true });
      if (!inserted.count) {
        const prior = await tx.paymentEvent.findUnique({ where: { provider_eventId: { provider, eventId } } });
        if (prior.orderId !== orderId) throw new AppError("Payment reference already used.", 409);
        return { order, alreadyPaid: order.paymentStatus === "paid", replay: true };
      }
    }

    const expected = order.totalPaise ?? order.total * 100;
    const wrongAmount = currency !== "INR" || (amountPaise != null && Number(amountPaise) !== expected);
    if (wrongAmount && !gateway) throw new AppError(currency !== "INR" ? "Payment currency does not match." : "Payment amount does not match.", 409);

    const now = new Date();
    if (gateway) {
      if (await tx.paymentAttempt.findFirst({ where: { orderId, providerPaymentId: razorpayPaymentId }, select: { id: true } })) {
        return { order, alreadyPaid: order.paymentStatus === "paid", replay: true };
      }
      const refund = wrongAmount ? "amount" : order.paymentStatus === "paid" ? "twice" : order.status === "cancelled" ? "late" : null;
      await recordCapture(tx, { order, paymentId: razorpayPaymentId, amountPaise, at: now, status: refund ? "refund_due" : "paid" });
      if (refund) {
        const marked = await tx.order.update({ where: { id: orderId }, data: { version: { increment: 1 } } });
        await tx.orderEvent.create({ data: {
          orderId, version: marked.version, tenantId: order.tenantId, branchId: order.branchId, type: "refund_due", publicPayload: JSON.stringify({ refund }),
        } });
        return { order: marked, alreadyPaid: order.paymentStatus === "paid", refund };
      }
    }
    if (order.status === "cancelled") throw new AppError("This order was cancelled.", 409);
    if (order.paymentStatus === "paid") return { order, alreadyPaid: true };

    const tenant = order.tenantId ? await tx.tenant.findUnique({ where: { id: order.tenantId } }) : null;
    const shift = provider === "counter" && order.branchId ? await openShiftFor(tx, order.branchId) : null;
    if (provider === "counter" && paymentMethod === "cash" && tenant?.posEnabled && !shift) {
      throw new AppError("Open the till before taking cash.", 409, { code: "SHIFT_CLOSED" });
    }
    const pointsEarned = tenant ? Math.floor((order.subtotal * (tenant.loyaltyEarnRate ?? 10)) / 100) : 0;
    const flipped = await tx.order.updateMany({
      where: { id: orderId, paymentStatus: { not: "paid" }, status: { not: "cancelled" } },
      data: {
        paymentStatus: "paid", paidAt: now, version: { increment: 1 }, pointsEarned,
        ...(gateway ? { razorpayPaymentId, paymentMethod: "online" } : {}),
        ...(provider === "counter" ? { payment: "counter" } : {}),
        ...(paymentMethod ? { paymentMethod } : {}),
        ...(shift ? { shiftId: shift.id } : {}),
        ...(staff && !order.staffId ? { staffId: staff.id } : {}),
      },
    });
    if (flipped.count !== 1) throw new AppError("This order cannot be settled.", 409);
    const fresh = await tx.order.findUnique({ where: { id: orderId } });
    await tx.orderEvent.create({ data: {
      orderId, version: fresh.version, tenantId: order.tenantId, branchId: order.branchId, actorId: staff?.id || null,
      type: "paid", publicPayload: JSON.stringify({ paymentStatus: "paid" }),
    } });
    if (pointsEarned > 0) {
      await tx.user.update({ where: { id: order.userId }, data: { points: { increment: pointsEarned } } });
      await tx.pointsEntry.create({ data: { tenantId: tenant.id, userId: order.userId, orderId: order.id, delta: pointsEarned, reason: "sale" } });
    }
    await enqueue(tx, { tenantId: order.tenantId, cause: `order.paid:${order.id}`, type: "order.notify", payload: { orderId: order.id, notifyBuyer: true } });
    if (order.branchId) await refreshBranchEta(tx, order.branchId);
    return { order: fresh, alreadyPaid: false };
  }, { timeout: 15_000 });
}

// One row per captured payment. The row made when the gateway was asked is used for the
// first capture; a second payment for the same order gets its own.
async function recordCapture(tx, { order, paymentId, amountPaise, at, status }) {
  const data = { status, providerPaymentId: paymentId, capturedAt: at, amountPaise: Number(amountPaise) };
  const open = await tx.paymentAttempt.findFirst({ where: { orderId: order.id, providerPaymentId: null }, orderBy: { createdAt: "asc" } });
  if (open) return tx.paymentAttempt.update({ where: { id: open.id }, data });
  return tx.paymentAttempt.create({ data: { orderId: order.id, tenantId: order.tenantId, providerOrderId: order.razorpayOrderId, ...data } });
}
