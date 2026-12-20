import { prisma } from "./db";
import { sharedLimit } from "./rateLimit";
import { codesOnScreen, sendText, smsAllowed, smsReady, textBudget } from "./sms";
import { createCode, currentCodeId, dropCode, redeemCode } from "@/modules/access/codes";

// Signing in with a phone number. Only guests can: a staff member's number must never
// become a way round their password. The account is made when the code has been typed in,
// not when it is asked for, so nobody can fill the customer list with other people's numbers.
const MINUTES = 5;

export function normalizePhone(raw) {
  const d = String(raw || "").replace(/\D/g, "");
  if (d.length === 10) return `+91${d}`;
  if (d.length === 12 && d.startsWith("91")) return `+${d}`;
  if (d.length >= 11 && d.length <= 15 && String(raw).trim().startsWith("+")) return `+${d}`;
  return null;
}

// The same phone on the same café always maps to ONE user row — enforced by the
// @@unique([tenantId, phone]) constraint. upsert() closes the check-then-act race
// two concurrent guest orders used to hit. New accounts start at 0 points (no
// free-points minting). Guest checkout creates it unverified; signing in claims it.
export async function findOrCreatePhoneUser(tenantId, phone, name = null) {
  const email = `${phone.replace("+", "p")}@phone.shoku`; // satisfies (tenantId,email) unique; never mailed
  return prisma.user.upsert({
    where: { tenantId_phone: { tenantId, phone } },
    update: {}, // existing row wins — never clobber its name/points/role/verified state
    create: { tenantId, phone, email, name, password: "", role: "customer", guest: true, waOptIn: true, points: 0 },
  });
}

export async function requestOtp({ tenant, phone: rawPhone, ip }) {
  const phone = normalizePhone(rawPhone);
  if (!phone || !smsAllowed(phone)) return { error: "Enter a valid 10-digit mobile number.", status: 400 };
  const shown = codesOnScreen();
  if (!shown && !smsReady()) return { error: "We can't send text codes right now. Please use your email, or ask at the counter.", status: 503 };

  const [person, place] = await Promise.all([
    sharedLimit(`otp:p:${phone}`, { limit: 3, windowMs: 600_000 }),
    sharedLimit(`otp:ip:${ip}`, { limit: 40, windowMs: 600_000 }), // a café's guests often share one Wi-Fi address
  ]);
  if (!person.ok) return { error: "Too many codes sent. Try again in a few minutes.", status: 429 };
  if (!place.ok) return { error: "Too many requests. Try again in a few minutes.", status: 429 };
  if (!shown && !(await textBudget(tenant.id))) return { error: "Text codes are paused for today. Please use your email, or ask at the counter.", status: 503 };

  const { id, code } = await createCode({ tenantId: tenant.id, phone, purpose: "login", minutes: MINUTES });
  if (shown) return { ok: true, phone, demoCode: code };
  if (!(await sendText(phone, `${code} is your ${tenant.name} sign-in code. It works for ${MINUTES} minutes. Don't share it with anyone.`))) {
    await dropCode(id);
    return { error: "We couldn't send the text. Please try again, or use your email.", status: 503 };
  }
  return { ok: true, phone };
}

// Called when the code is typed in. Success claims the account: the number is verified and
// the orders and points collected as a guest now belong to the person.
export async function verifyOtp(tenantId, rawPhone, code) {
  const phone = normalizePhone(rawPhone);
  if (!phone) return null;
  const id = await currentCodeId({ tenantId, phone, purpose: "login" });
  if (!id || !(await redeemCode(id, code, { tenantId, purpose: "login" }))) return null;
  const user = await findOrCreatePhoneUser(tenantId, phone);
  if (user.role !== "customer") return null;
  return prisma.user.update({
    where: { id: user.id },
    data: { otpHash: null, otpExpires: null, otpAttempts: 0, phoneVerified: true, guest: false },
  });
}
