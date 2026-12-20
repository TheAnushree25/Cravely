import { prisma } from "@/lib/db";
import { capturedPayments, createRazorpayOrder, findProviderOrder, publicKeyId } from "@/lib/payments";
import { inScope } from "@/modules/access/guard";
import { logActivity } from "@/modules/activity/service";
import { recordMove } from "@/modules/pos/drawer";
import { AppError, notFound, text } from "@/modules/shared/errors";
import { withLock } from "@/modules/shared/live";
import { settleOrder } from "./settlement";

const due = (order) => order.totalPaise ?? order.total * 100;

// The gateway's own number for an order, kept on the order and on the try that asked for it.
const adopt = (orderId, attemptId, providerOrderId) => prisma.$transaction([
  prisma.paymentAttempt.update({ where: { id: attemptId }, data: { status: "pending", providerOrderId } }),
  prisma.order.updateMany({ where: { id: orderId, razorpayOrderId: null }, data: { razorpayOrderId: providerOrderId } }),
]);

const capture = (order, payment, eventId) => settleOrder({
  orderId: order.id, razorpayPaymentId: payment.id, amountPaise: payment.amount, currency: payment.currency, eventId: eventId || `capture:${payment.id}`, provider: "razorpay",
});

// Opens the gateway's payment for an order, or the same one again. One order has one payment
// there: a first try whose answer got lost is looked up by our own number, never repeated.
export async function startPayment(order) {
  const claim = await withLock("pay", order.id, async (tx) => {
    const now = await tx.order.findUnique({ where: { id: order.id } });
    if (now.status === "cancelled" || now.paymentStatus === "paid") {
      throw new AppError(now.status === "cancelled" ? "This order was cancelled." : "This order is already paid.", 409, { orderId: order.id, closed: true });
    }
    if (now.razorpayOrderId) return { providerId: now.razorpayOrderId };
    const lost = await tx.paymentAttempt.findFirst({ where: { orderId: order.id, providerOrderId: null }, orderBy: { createdAt: "asc" } });
    if (lost?.status === "starting" && Date.now() - lost.updatedAt.getTime() < 20_000) throw new AppError("Your payment is being opened. Give it a few seconds.", 409, { orderId: order.id });
    const attempt = lost
      ? await tx.paymentAttempt.update({ where: { id: lost.id }, data: { status: "starting" } })
      : await tx.paymentAttempt.create({ data: { orderId: order.id, tenantId: order.tenantId, amountPaise: due(order), status: "starting" } });
    return { attempt, again: !!lost };
  });

  const amount = due(order);
  const answer = (id) => ({ keyId: publicKeyId(), razorpayOrderId: id, amount, currency: "INR", orderId: order.id });
  if (claim.providerId) return answer(claim.providerId);
  try {
    const opened = (claim.again && (await findProviderOrder(order.id, amount))) ||
      (await createRazorpayOrder({ amount, currency: "INR", receipt: order.id, notes: { orderId: order.id, tenantId: order.tenantId } }));
    if (!opened.id || opened.amount !== amount || opened.currency !== "INR") throw new Error("Unexpected answer from the payment service");
    await adopt(order.id, claim.attempt.id, opened.id);
    return answer(opened.id);
  } catch (e) {
    console.error(`[payments] could not open a payment for ${order.id}:`, e.message);
    await prisma.paymentAttempt.updateMany({ where: { id: claim.attempt.id, providerOrderId: null }, data: { status: "reconcile" } });
    throw new AppError("We couldn't reach the payment service. Nothing was charged. Try again, or pay at the counter.", 502, { orderId: order.id });
  }
}

// What the gateway knows about an order that looks unpaid here. Money it already has is
// booked on the spot. → true when the order turns out to be paid. Throws when it can't say.
export async function checkGateway(order) {
  let providerId = order.razorpayOrderId;
  if (!providerId) {
    const lost = await prisma.paymentAttempt.findFirst({ where: { orderId: order.id, provider: "razorpay" } });
    const found = lost && (await findProviderOrder(order.id, due(order)));
    if (!found) return false;
    await adopt(order.id, lost.id, found.id);
    providerId = found.id;
  }
  const payments = await capturedPayments(providerId);
  for (const payment of payments) await capture(order, payment);
  return payments.length > 0;
}

// A signed message from the gateway. They can come twice, late and out of order.
export async function gatewayEvent(message, eventId) {
  const payment = message?.payload?.payment?.entity;
  if (message?.event === "refund.processed") return bookRefund(message.payload?.refund?.entity, payment, eventId);
  if (!payment?.order_id) return;
  if (message.event === "payment.failed") {
    // The guest can still try again on the same order, so nothing is released here.
    await prisma.paymentAttempt.updateMany({ where: { providerOrderId: payment.order_id, status: "pending" }, data: { status: "retryable" } });
  }
  if (!["payment.captured", "order.paid"].includes(message.event)) return;
  const order = (await prisma.order.findFirst({ where: { razorpayOrderId: payment.order_id } })) || (await lostOrder(payment));
  if (!order) return; // the same account may serve other shops too
  if (!payment.id || payment.status !== "captured" || !payment.currency || !Number.isSafeInteger(payment.amount)) throw new AppError("This capture is incomplete.", 400);
  await capture(order, payment, eventId);
}

// A payment can arrive before the answer that told us the gateway's number for the order.
async function lostOrder(payment) {
  const id = payment.notes?.orderId;
  const lost = typeof id === "string" && (await prisma.paymentAttempt.findFirst({ where: { orderId: id, providerOrderId: null } }));
  if (!lost) return null;
  await adopt(id, lost.id, payment.order_id);
  return prisma.order.findUnique({ where: { id } });
}

// The gateway paid money back, whoever asked it to.
async function bookRefund(refund, payment, eventId) {
  if (!refund?.id || !refund.payment_id || !Number.isSafeInteger(refund.amount)) return;
  const attempt = await prisma.paymentAttempt.findFirst({ where: { providerPaymentId: refund.payment_id }, include: { order: true } });
  if (!attempt) return;
  const { order } = attempt;
  await prisma.$transaction(async (tx) => {
    const first = await tx.paymentEvent.createMany({ data: [{ tenantId: order.tenantId, provider: "razorpay", eventId: eventId || `refund:${refund.id}`, orderId: order.id, payloadRef: refund.id }], skipDuplicates: true });
    if (!first.count) return;
    const back = Math.max(refund.amount, Number(payment?.amount_refunded) || 0);
    const whole = back >= attempt.amountPaise;
    const stray = ["refund_due", "refunded"].includes(attempt.status);
    const known = stray ? attempt.status === "refunded" : order.refundState === "done";
    if (stray) await tx.paymentAttempt.update({ where: { id: attempt.id }, data: { status: whole ? "refunded" : "refund_due" } });
    else {
      await tx.order.update({ where: { id: order.id }, data: {
        refundState: whole ? "done" : "under_review", refundRef: refund.id, refundAmount: Math.round(back / 100), refundAt: new Date(), version: { increment: 1 },
      } });
    }
    if (!known && order.branchId) {
      await recordMove(tx, {
        gate: { tenantId: order.tenantId, staff: { id: "gateway", name: "Payment service" } }, branchId: order.branchId, orderId: order.id,
        kind: "refund", method: "online", amountPaise: -refund.amount, reason: `Refund ${refund.id}`,
      });
    }
  });
}

// Staff take the money at the counter. For an order that was meant to be paid online the
// gateway is asked first, so nobody pays twice.
export async function collectPayment({ gate, orderId, method, reference, seenPaise = null }) {
  const order = await prisma.order.findFirst({ where: { id: orderId, tenantId: gate.tenantId } });
  if (!order || !inScope(gate, order.branchId)) throw notFound("That order");
  if (!["cash", "upi", "card", "other"].includes(method)) throw new AppError("Choose how the guest pays.", 409);
  if (order.payment === "online" && order.paymentStatus !== "paid") {
    const online = await checkGateway(order).catch(() => { throw new AppError("We can't check the online payment right now. Ask the guest to look at their bank app, then try again.", 503); });
    if (online) return { order: await prisma.order.findUnique({ where: { id: order.id } }), paidOnline: true };
  }
  const { order: paid, alreadyPaid } = await settleOrder({
    orderId, provider: "counter", eventId: `collect:${orderId}`, paymentMethod: method, reference: text(reference, 80), staff: gate.staff, amountPaise: seenPaise,
  });
  if (!alreadyPaid) await logActivity({ gate, branchId: paid.branchId, action: "order.collect", target: paid.orderNo || paid.id, meta: { method, amount: paid.total } });
  return { order: paid, paidOnline: false };
}
