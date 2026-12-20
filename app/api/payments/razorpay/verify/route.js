import { prisma } from "@/lib/db";
import { readCapturedPayment, verifyPaymentSignature } from "@/lib/payments";
import { getCurrentTenant } from "@/lib/tenant";
import { currentDiner } from "@/modules/access/guard";
import { assertSameOrigin } from "@/modules/access/origin";
import { settleOrder } from "@/modules/payments/settlement";
import { AppError, notFound } from "@/modules/shared/errors";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The guest's browser says the payment went through. The signature proves it talked to the
// gateway; the gateway itself then says how much really arrived.
export const POST = api(async (req) => {
  assertSameOrigin(req);
  const { razorpayOrderId, razorpayPaymentId, signature, orderId } = await readJson(req);
  const tenant = await getCurrentTenant();
  const diner = tenant && (await currentDiner(tenant.id));
  if (!diner) throw new AppError("Please sign in.", 401);
  if (!verifyPaymentSignature({ orderId: razorpayOrderId, paymentId: razorpayPaymentId, signature })) throw new AppError("This payment couldn't be checked.", 400);
  const order = await prisma.order.findFirst({ where: { id: String(orderId), tenantId: tenant.id, userId: diner.id, razorpayOrderId: String(razorpayOrderId) } });
  if (!order) throw notFound("That order");

  const payment = await readCapturedPayment(razorpayPaymentId, razorpayOrderId);
  if (!payment) throw new AppError("Your bank is still confirming the payment. Look at your order before you pay again.", 409);
  const { refund } = await settleOrder({
    orderId: order.id, razorpayPaymentId: payment.id, amountPaise: payment.amount, currency: payment.currency, eventId: `capture:${payment.id}`, provider: "razorpay",
  });
  if (refund) throw new AppError("This order was already closed when your payment arrived. The café will give the money back.", 409, { refund: true });
  return { ok: true, id: order.id };
});
