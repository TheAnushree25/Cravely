import { prisma } from "@/lib/db";
import { waMode } from "@/lib/whatsapp-delivery.mjs";
import { audience, cafeName } from "./audience";
import { personalize } from "./rules";

const DAY = 86_400_000, MOST = 200;

const CLOSE = "Hi {name}, you're only {toReward} points away from a reward at {brand}. One more visit could do it.";
const MISSED = "Hi {name}, we miss you at {brand}. Come by when you're near, we'd love to see you again.";

function messageFor(p) {
  if (p.toReward >= 1 && p.toReward <= 60) return CLOSE;
  return p.daysAway >= 30 && p.daysAway <= 60 ? MISSED : null;
}

// Two friendly reminders a café can leave running: close to a reward, and not seen for a
// month or two. Nobody gets more than one a week. They are queued here and sent by send.js.
export async function sendNudges({ db = prisma, now = new Date() } = {}) {
  const cafes = await db.tenant.findMany({ where: { status: "active", waNudges: true } });
  let queued = 0;
  for (const cafe of cafes) queued += await remind(db, cafe, now);
  return queued ? `${queued} queued` : undefined;
}

// The lock keeps two runs from both deciding that somebody hasn't heard from us this week.
// What a café only tried out in demo mode never reached anybody, so it doesn't count later.
const remind = (db, cafe, now) => db.$transaction(async (tx) => {
  await tx.$executeRaw`select pg_advisory_xact_lock(hashtextextended(${`nudges:${cafe.id}`}, 0))`;
  const demo = waMode(cafe) === "demo";
  const lately = await tx.message.findMany({
    where: { tenantId: cafe.id, kind: "nudge", createdAt: { gt: new Date(now.getTime() - 7 * DAY) }, status: { notIn: demo ? ["skipped"] : ["skipped", "demo"] } }, select: { userId: true },
  });
  const heard = new Set(lately.map((m) => m.userId));
  const people = (await audience(tx, cafe.id, now)).filter((p) => !heard.has(p.id) && messageFor(p)).slice(0, MOST);
  if (people.length) await tx.message.createMany({
    data: people.map((p) => ({
      tenantId: cafe.id, userId: p.id, kind: "nudge", status: "queued", to: p.phone, toName: p.name || null, createdAt: now,
      body: personalize(messageFor(p), p, cafeName(cafe)), provider: demo ? "demo" : null,
    })),
  });
  return people.length;
}, { maxWait: 8000, timeout: 30_000 });
