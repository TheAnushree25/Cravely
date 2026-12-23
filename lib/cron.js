import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s) => createHash("sha256").update(String(s)).digest();

// The server's own clock proves itself with CRON_SECRET. Local jobs send x-cron-key.
// Vercel Cron sends Authorization: Bearer <CRON_SECRET>. Never put the secret in the address.
function matches(value, secret) {
  return timingSafeEqual(digest(value || ""), digest(secret));
}

export function isCron(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  if (matches(req.headers.get("x-cron-key") || "", secret)) return true;
  const auth = req.headers.get("authorization") || "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  return !!bearer && matches(bearer, secret);
}
