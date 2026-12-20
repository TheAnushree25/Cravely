import { prisma } from "./db";

// Two limiters with the same shape of answer.
//
// rateLimit       in this process's memory. Cheap, for things that only cost a little.
// sharedLimit     in Postgres, so it survives a restart and holds across several copies
//                 of the app. For anything that sends a text, checks a secret or lets a
//                 stranger write to the database.
const buckets = new Map();

export function rateLimit(key, { limit = 10, windowMs = 60_000 } = {}) {
  const now = Date.now();

  // Opportunistic prune so the Map can't grow without bound.
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (now > v.reset) buckets.delete(k);
  }

  const b = buckets.get(key);
  if (!b || now > b.reset) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return { ok: true, remaining: limit - 1, retryAfter: 0 };
  }
  if (b.count >= limit) {
    return { ok: false, remaining: 0, retryAfter: Math.ceil((b.reset - now) / 1000) };
  }
  b.count++;
  return { ok: true, remaining: limit - b.count, retryAfter: 0 };
}

// One statement, so two requests arriving together can't both take the last slot.
// Times are kept as milliseconds to stay clear of the database's own time zone.
export async function sharedLimit(key, { limit = 10, windowMs = 60_000, db = prisma } = {}) {
  const now = Date.now();
  const id = String(key).slice(0, 200);
  const [row] = await db.$queryRaw`
    INSERT INTO "RateWindow" ("key", "count", "resetMs") VALUES (${id}, 1, ${now + windowMs}::bigint)
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateWindow"."resetMs" <= ${now}::bigint THEN 1 ELSE "RateWindow"."count" + 1 END,
      "resetMs" = CASE WHEN "RateWindow"."resetMs" <= ${now}::bigint THEN EXCLUDED."resetMs" ELSE "RateWindow"."resetMs" END
    RETURNING "count", "resetMs"`;
  const count = Number(row.count);
  const ok = count <= limit;
  return { ok, remaining: Math.max(0, limit - count), retryAfter: ok ? 0 : Math.max(1, Math.ceil((Number(row.resetMs) - now) / 1000)) };
}

// Gives the tries back, for example after the right PIN.
export const clearLimit = (key, db = prisma) => db.rateWindow.deleteMany({ where: { key: String(key).slice(0, 200) } });

// The visitor's address, from a Request (route handlers) or a NextAuth req object.
// Every proxy adds the address it saw on the right, so only the last entries can be
// trusted: anything the visitor typed into the header themself sits further left.
// TRUSTED_PROXIES = how many proxies of ours stand in front of the app (1 = nginx or the
// host's own router, 2 = Cloudflare in front of an nginx that doesn't restore the address).
export function clientIp(req) {
  const h = req?.headers;
  const get = (k) => (typeof h?.get === "function" ? h.get(k) : h?.[k]);
  const hops = Math.max(1, Number(process.env.TRUSTED_PROXIES) || 1);
  const chain = String(get("x-forwarded-for") || "").split(",").map((s) => s.trim()).filter(Boolean);
  const ip = chain[Math.max(0, chain.length - hops)] || String(get("x-real-ip") || "").trim();
  return ip.slice(0, 64) || "unknown";
}
