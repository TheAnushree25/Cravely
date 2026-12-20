import crypto from "crypto";

// Razorpay adapter — dependency-free (REST + HMAC). Env-keyed; degrades gracefully
// when unconfigured so the app still runs (callers fall back to the mock flow).
//   RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET   — from the Razorpay dashboard
//   RAZORPAY_WEBHOOK_SECRET                 — set when you configure the webhook
const KEY_ID = process.env.RAZORPAY_KEY_ID || "";
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || "";
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || "";

export function isPaymentsConfigured() {
  return Boolean(KEY_ID && KEY_SECRET);
}

// The key id is publishable (used by the browser Checkout widget).
export function publicKeyId() {
  return KEY_ID;
}

const API = "https://api.razorpay.com/v1";
const signIn = () => ({ Authorization: "Basic " + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString("base64") });

async function ask(path) {
  if (!isPaymentsConfigured()) throw new Error("Payments are not set up");
  const res = await fetch(API + path, { cache: "no-store", signal: AbortSignal.timeout(8000), headers: signIn() });
  if (!res.ok) throw new Error(`The payment service answered ${res.status}`);
  return res.json();
}

const isCaptured = (payment, providerOrderId) => payment.order_id === providerOrderId && payment.status === "captured" &&
  payment.currency === "INR" && Number.isSafeInteger(payment.amount);

// Every payment that went through for one of the gateway's orders. Throws when it can't say.
export async function capturedPayments(providerOrderId) {
  const { items = [] } = await ask(`/orders/${encodeURIComponent(providerOrderId)}/payments`);
  return items.filter((p) => isCaptured(p, providerOrderId));
}

// The gateway's order for one of ours, when an earlier answer got lost on the way.
export async function findProviderOrder(receipt, amount) {
  const { items = [] } = await ask(`/orders?receipt=${encodeURIComponent(receipt)}`);
  return items.find((o) => o.receipt === receipt && o.amount === amount && o.currency === "INR") || null;
}

// Create a Razorpay order. `amount` is in the smallest unit (paise for INR).
export async function createRazorpayOrder({ amount, currency = "INR", receipt, notes }) {
  if (!isPaymentsConfigured()) throw new Error("Payments not configured");
  const res = await fetch(`${API}/orders`, {
    method: "POST", signal: AbortSignal.timeout(10000),
    headers: { "Content-Type": "application/json", ...signIn() },
    body: JSON.stringify({ amount, currency, receipt, notes, payment_capture: 1 }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`Razorpay order failed (${res.status}): ${txt.slice(0, 200)}`);
  }
  return res.json();
}

// Verify the checkout-handler signature: HMAC_SHA256("orderId|paymentId", key_secret).
export function verifyPaymentSignature({ orderId, paymentId, signature }) {
  if (!KEY_SECRET || !orderId || !paymentId || !signature) return false;
  const expected = crypto.createHmac("sha256", KEY_SECRET).update(`${orderId}|${paymentId}`).digest("hex");
  return safeEqual(expected, signature);
}

// Verify a webhook payload signature against the raw request body.
export function verifyWebhookSignature(rawBody, signature) {
  if (!WEBHOOK_SECRET || !rawBody || !signature) return false;
  const expected = crypto.createHmac("sha256", WEBHOOK_SECRET).update(rawBody).digest("hex");
  return safeEqual(expected, signature);
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export async function readCapturedPayment(paymentId, providerOrderId) {
  const payment = await ask("/payments/" + encodeURIComponent(paymentId)).catch(() => null);
  return payment?.id === paymentId && isCaptured(payment, providerOrderId) ? payment : null;
}
