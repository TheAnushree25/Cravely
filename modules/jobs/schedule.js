import { prisma } from "@/lib/db";
import { sharedLimit } from "@/lib/rateLimit";
import { istParts } from "@/modules/shared/time";
import { closeOldTickets } from "@/modules/kitchen/service";
import { sendNudges } from "@/modules/marketing/nudges";
import { sendQueued } from "@/modules/marketing/send";
import { sweepAvailability } from "@/modules/menu/availability";
import { expireUnpaidOrders } from "@/modules/orders/expire";
import { rollUp } from "@/modules/platform/analytics/rollup";
import { publishDue } from "@/modules/platform/announcements";
import { probe } from "@/modules/platform/health";
import { refreshLate } from "@/modules/platform/subscriptions";
import { tidy } from "./tidy";
import { workBatch } from "./worker.mjs";

// Everything the app does by itself. scripts/run-jobs.mjs is the clock: twice a minute it
// asks the app (POST /api/cron/tick) to run whatever is due.
//   every: minutes between runs      daily: "11:00" (India time)
//   run({ db, now }) → a short note about what was done, or nothing
export const JOBS = [
  { name: "outbox", every: 0, run: ({ db }) => workBatch(db) },
  { name: "unpaid-orders", every: 1, run: expireUnpaidOrders },
  { name: "old-tickets", every: 30, run: closeOldTickets },
  { name: "messages", every: 0, run: sendQueued },
  { name: "availability", every: 1, run: sweepAvailability },
  { name: "announcements", every: 1, run: publishDue },
  { name: "health", every: 5, run: probe },
  { name: "platform-numbers", every: 15, run: rollUp },
  { name: "late-invoices", daily: "02:00", run: refreshLate },
  { name: "nudges", daily: "11:00", run: sendNudges },
  { name: "tidy", every: 60, run: tidy },
];

// Is it this job's turn? The answer is claimed in the database, so two copies of the app
// asked at the same moment don't both run it.
async function myTurn(job, { db, now }) {
  if (job.daily) {
    const { dateStr, minutes } = istParts(now);
    const [h, m] = job.daily.split(":").map(Number);
    if (minutes < h * 60 + m) return false;
    return (await sharedLimit(`job:${job.name}:${dateStr}`, { limit: 1, windowMs: 26 * 3_600_000, db })).ok;
  }
  if (!job.every) return true;
  return (await sharedLimit(`job:${job.name}`, { limit: 1, windowMs: job.every * 60_000 - 5_000, db })).ok;
}

// The last good and the last failed run of each job are kept, under fixed ids.
async function remember(db, name, ok, detail, now) {
  const data = { name, ok, detail: String(detail || "").slice(0, 300), createdAt: now };
  const id = `${ok ? "ok" : "failed"}:${name}`;
  await db.jobRun.upsert({ where: { id }, update: data, create: { id, ...data } });
}

export async function runDue({ db = prisma, now = new Date(), jobs = JOBS } = {}) {
  const ran = {};
  for (const job of jobs) {
    try {
      if (!(await myTurn(job, { db, now }))) continue;
      const result = await job.run({ db, now });
      const failed = result?.failed > 0;
      ran[job.name] = result ?? "ok";
      await remember(db, job.name, !failed, typeof result === "string" ? result : result ? JSON.stringify(result) : "", now);
    } catch (e) {
      console.error(`[jobs] ${job.name}`, e);
      ran[job.name] = "failed";
      await remember(db, job.name, false, e?.message, now).catch(() => {});
    }
  }
  return ran;
}
