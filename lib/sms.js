import { sharedLimit } from "./rateLimit";
import { todayIst } from "@/modules/shared/time";

// Text messages: sign-in codes and order-tracking codes. Twilio is the one gateway wired
// up. Without its three settings nothing is sent. On a developer's PC the code is shown on
// the screen instead; on a live site the request is refused, so nobody is left waiting for
// a text that was never sent.

function gateway() {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } = process.env;
  return sid && token && from ? { sid, token, from } : null;
}

export const smsReady = () => !!gateway();

// May the code be shown on the screen? Never once a gateway is set up.
export const codesOnScreen = () => !smsReady() && (process.env.NODE_ENV !== "production" || process.env.OTP_DEMO === "1");

// Indian mobile numbers only, unless SMS_COUNTRIES lists more dialling codes ("91,971").
// Sending codes to expensive foreign numbers is a known way to run up someone else's bill.
export function smsAllowed(phone) {
  const codes = String(process.env.SMS_COUNTRIES || "91").split(",").map((c) => c.replace(/\D/g, "")).filter(Boolean);
  return codes.some((code) => (code === "91" ? /^\+91[6-9]\d{9}$/.test(phone) : String(phone).startsWith(`+${code}`)));
}

// A ceiling per café and day, so a script that keeps asking for codes can't run up the bill.
export async function textBudget(tenantId) {
  const limit = Math.max(1, Number(process.env.SMS_DAILY_PER_CAFE) || 500);
  return (await sharedLimit(`sms:${tenantId}:${todayIst()}`, { limit, windowMs: 86_400_000 })).ok;
}

// Sends one text. Resolves to false when the gateway refused it; never throws, and never
// writes the message or the number to the log.
export async function sendText(to, body) {
  const g = gateway();
  if (!g) return false;
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(g.sid)}/Messages.json`, {
      method: "POST",
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: "Basic " + Buffer.from(`${g.sid}:${g.token}`).toString("base64") },
      body: new URLSearchParams({ To: to, From: g.from, Body: body }),
    });
    if (!res.ok) console.error(`[sms] gateway answered ${res.status}`);
    return res.ok;
  } catch (e) {
    console.error(`[sms] gateway unreachable: ${e?.name || "error"}`);
    return false;
  }
}
