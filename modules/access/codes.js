import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { newToken } from "@/modules/shared/ids";

// Six-digit codes sent by text: "login" signs a guest in, "track" lets someone who lost
// their tracking link find the order again.
export const MAX_TRIES = 5;

const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

// Mixed with the app's secret: there are only a million codes, so a plain fingerprint
// could be turned back into the code by anyone who sees the table.
const fingerprint = (id, code) => createHmac("sha256", process.env.NEXTAUTH_SECRET || "local").update(`${id}:${code}`).digest();

// A new code replaces any earlier one for the same number.
export async function createCode({ tenantId, phone, purpose, orderNo = "", minutes }) {
  const id = newToken(12);
  const code = newCode();
  const now = new Date();
  await prisma.$transaction([
    prisma.trackChallenge.updateMany({ where: { tenantId, phone, purpose, consumedAt: null }, data: { consumedAt: now } }),
    prisma.trackChallenge.create({
      data: { id, tenantId, phone, purpose, orderNo, codeHash: fingerprint(id, code).toString("hex"), expiresAt: new Date(now.getTime() + minutes * 60_000) },
    }),
  ]);
  return { id, code };
}

// For signing in, where the person only types their number and the code.
export async function currentCodeId({ tenantId, phone, purpose }) {
  const row = await prisma.trackChallenge.findFirst({
    where: { tenantId, phone, purpose, consumedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { id: true },
  });
  return row?.id || null;
}

export const dropCode = (id) => prisma.trackChallenge.updateMany({ where: { id, consumedAt: null }, data: { consumedAt: new Date() } });

// The right code works once. A try is counted before the code is looked at, so a burst of
// guesses sent at the same moment still only gets five of them.
export async function redeemCode(id, code, { tenantId, purpose }) {
  const typed = String(code ?? "").trim();
  if (typeof id !== "string" || !/^\d{6}$/.test(typed)) return null;
  const now = new Date();
  const open = { id, tenantId, purpose, consumedAt: null, expiresAt: { gt: now } };
  const counted = await prisma.trackChallenge.updateMany({ where: { ...open, attempts: { lt: MAX_TRIES } }, data: { attempts: { increment: 1 } } });
  if (!counted.count) return null;
  const row = await prisma.trackChallenge.findUnique({ where: { id } });
  const kept = Buffer.from(row.codeHash, "hex");
  const given = fingerprint(id, typed);
  if (kept.length !== given.length || !timingSafeEqual(kept, given)) return null;
  const used = await prisma.trackChallenge.updateMany({ where: open, data: { consumedAt: now } });
  return used.count ? row : null;
}
