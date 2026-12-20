import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s) => createHash("sha256").update(String(s)).digest();

// The server's own clock proves itself with CRON_SECRET in the x-cron-key header. Never in
// the address, where it would end up in logs.
export function isCron(req) {
  const secret = process.env.CRON_SECRET;
  return !!secret && timingSafeEqual(digest(req.headers.get("x-cron-key") || ""), digest(secret));
}
