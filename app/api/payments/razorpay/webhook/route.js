import { verifyWebhookSignature } from "@/lib/payments";
import { gatewayEvent } from "@/modules/payments/service";
import { AppError } from "@/modules/shared/errors";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// Messages from the payment gateway, proven by a signature over the exact text. Anything but
// a 2xx answer makes the gateway send the message again later.
export const POST = api(async (req) => {
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature") || "")) throw new AppError("Invalid signature", 400);
  let message;
  try { message = JSON.parse(raw); } catch { throw new AppError("Invalid message", 400); }
  await gatewayEvent(message, req.headers.get("x-razorpay-event-id")?.slice(0, 120) || null);
  return { ok: true };
});
