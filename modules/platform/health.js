// Is everything running? A job looks every five minutes and writes down what it saw, the page
// reads that. A look never sends a message, never moves money and never writes down a secret.
import { recordAudit } from "@/lib/audit";
import { encryptionEnabled } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { llmEnabled } from "@/lib/llm";
import { isPaymentsConfigured } from "@/lib/payments";
import { smsReady } from "@/lib/sms";
import { waMode } from "@/lib/whatsapp-delivery.mjs";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { parseMap } from "@/modules/shared/json";
import { ago, spell, stamp } from "@/modules/shared/time";
import { tidy } from "./audit";
import { platformAi } from "./settings";

const MIN = 60_000, STALE = 15 * MIN, PAGE = 20, HISTORY = 24;
const OFF = "Not set up.";
const FAILED = { failedAt: { not: null }, completedAt: null };
const count = (n, one, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;
const good = (detail) => ({ ok: true, detail });
const bad = (detail) => ({ ok: false, detail });

/* ------------------------------- What is looked at ------------------------------- */

// The last good and the last failed run of each job (modules/jobs/schedule.js keeps just those).
async function jobRuns(db) {
  const rows = await db.jobRun.findMany({ where: { OR: [{ id: { startsWith: "ok:" } }, { id: { startsWith: "failed:" } }] }, orderBy: { name: "asc" } });
  const jobs = new Map();
  for (const { name, ok, detail, createdAt } of rows) jobs.set(name, { ...jobs.get(name), name, ...(ok ? { ok: createdAt } : { failed: createdAt, error: tidy(detail) }) });
  return [...jobs.values()].map((j) => ({ ...j, label: j.name.charAt(0).toUpperCase() + j.name.slice(1).replace(/-/g, " "), failing: !!j.failed && !(j.ok > j.failed) }));
}

const RUN_JOBS = "Make sure scripts/run-jobs.mjs is running on the server";
// `todo` is what to do when a look isn't good. `setup` marks what only has to be entered once.
const CHECKS = {
  database: {
    label: "Database", todo: "Pages are slow until this is quick again. Check how busy the database server is.",
    async look(db) {
      const start = performance.now();
      await db.$queryRaw`select 1`;
      const ms = Math.round(performance.now() - start);
      return { ok: ms < 1000, detail: `Answers in ${Math.max(1, ms).toLocaleString("en-IN")} ms.` };
    },
  },
  jobs: {
    label: "Background jobs", todo: `${RUN_JOBS}, then read the last error of each job here.`,
    async look(db, now) {
      const jobs = await jobRuns(db), failing = jobs.filter((j) => j.failing);
      const last = Math.max(0, ...jobs.map((j) => Math.max(j.ok || 0, j.failed || 0)));
      if (now - last > STALE) return bad(last ? `Nothing has run since ${stamp(last)}.` : "None has run yet.");
      return failing.length ? bad(`${failing.map((j) => j.label).join(", ")} failed.`) : good("All of them ran without an error.");
    },
  },
  messages: {
    label: "Order messages", todo: `${RUN_JOBS}. It sends what is waiting.`,
    async look(db, now) {
      const due = { completedAt: null, failedAt: null, nextRunAt: { lte: now } };
      const [waiting, oldest] = await Promise.all([db.outboxEvent.count({ where: due }), db.outboxEvent.findFirst({ where: due, orderBy: { nextRunAt: "asc" }, select: { nextRunAt: true } })]);
      if (!oldest) return good("Nothing is waiting.");
      const late = now - oldest.nextRunAt;
      return { ok: late < STALE, detail: `${count(waiting, "message")} waiting, the oldest for ${spell(late / MIN)}.` };
    },
  },
  failed: {
    label: "Failed messages", todo: "Open them below. Try each one again, or drop it when it no longer matters.",
    async look(db) {
      const failed = await db.outboxEvent.count({ where: FAILED });
      return failed ? bad(`${count(failed, "message")} couldn't be sent.`) : good("None.");
    },
  },
  open: {
    label: "Open payments", todo: "The app asks Razorpay about these every minute. If they stay, check the Razorpay keys on the server.",
    async look(db, now) {
      const stuck = await db.paymentAttempt.count({
        where: { status: { in: ["starting", "pending", "reconcile"] }, createdAt: { lt: new Date(now - 60 * MIN) }, order: { paymentStatus: { not: "paid" }, status: { not: "cancelled" } } },
      });
      return stuck ? bad(`${count(stuck, "online payment")} undecided for over an hour.`) : good("None is stuck.");
    },
  },
  payments: {
    label: "Online payments", setup: true, todo: "Guests can only pay at the counter until the three Razorpay settings are on the server.",
    async look() {
      if (!isPaymentsConfigured()) return bad(OFF);
      return process.env.RAZORPAY_WEBHOOK_SECRET ? good("Set up.") : bad("RAZORPAY_WEBHOOK_SECRET is missing, so payments can be confirmed late.");
    },
  },
  sms: {
    label: "Text messages", setup: true, todo: "Sign-in codes can't be sent until the three Twilio settings are on the server.",
    look: async () => (smsReady() ? good("Set up.") : bad(OFF)),
  },
  whatsapp: {
    label: "WhatsApp", setup: true, todo: "Each café enters its own WhatsApp account in its settings.",
    async look(db) {
      const on = await db.tenant.findMany({ where: { waEnabled: true, status: "active" }, select: { name: true, waEnabled: true, waProvider: true, waConfig: true }, orderBy: { name: "asc" } });
      const empty = on.filter((t) => waMode(t) === "demo");
      if (empty.length) return bad(`${count(empty.length, "café")} switched it on without account details: ${empty.slice(0, 3).map((t) => t.name).join(", ")}${empty.length > 3 ? " and others" : ""}.`);
      return on.length ? good(`${count(on.length, "café sends", "cafés send")} with their own account.`) : bad(OFF);
    },
  },
  ai: {
    label: "AI", setup: true, todo: "Cafés without an AI account of their own can't use the AI features. Add one in Settings.",
    look: async (db) => ((await platformAi(db)) || llmEnabled() ? good("Set up.") : bad(OFF)),
  },
  encryption: {
    label: "Encryption key", setup: true, todo: "Put KEY_ENCRYPTION_KEY on the server. Until then, keys that cafés enter are stored readable.",
    look: async () => (encryptionEnabled() ? good("Set up.") : bad(process.env.NODE_ENV === "production" ? "KEY_ENCRYPTION_KEY is missing." : OFF)),
  },
};

// Run by the jobs clock every five minutes.
export async function probe({ db = prisma, now = new Date() } = {}) {
  const rows = [];
  for (const [name, { look }] of Object.entries(CHECKS)) {
    const start = performance.now();
    // A look that breaks is a problem of its own, and the others still go on.
    const { ok, detail } = await look(db, now).catch((e) => { console.error(`[health] ${name}`, e); return bad("This couldn't be checked."); });
    rows.push({ name, ok, detail: detail.slice(0, 300), ms: Math.round(performance.now() - start), createdAt: now });
  }
  await db.healthProbe.createMany({ data: rows });
  const problems = rows.filter((r) => stateOf(r, now) === "bad");
  return problems.length ? `needs attention: ${problems.map((r) => r.name).join(", ")}` : undefined;
}

/* ------------------------------- What the page shows ------------------------------- */

// Never looked, looked too long ago to tell, fine, not set up, or a problem.
export function stateOf(look, now = new Date()) {
  if (!look) return "unknown";
  if (now - look.createdAt > STALE) return "stale";
  return look.ok ? "good" : look.detail === OFF ? "off" : "bad";
}

const lastLooks = (most) => prisma.$queryRaw`
  select p."name", p."ok", p."detail", p."createdAt" from unnest(${Object.keys(CHECKS)}::text[]) as n("name")
  cross join lateral (select * from "HealthProbe" h where h."name" = n."name" order by h."createdAt" desc limit ${most}) p`;

async function checked(most, now) {
  const looks = await lastLooks(most);
  const checks = Object.entries(CHECKS).map(([name, { label, todo, setup = false }]) => {
    const history = looks.filter((l) => l.name === name), [last] = history, state = stateOf(last, now);
    return {
      name, label, setup, state, detail: last?.detail || "", at: last?.createdAt || null, todo: ["bad", "off"].includes(state) ? todo : "",
      history: history.map((l) => ({ at: l.createdAt, ok: l.ok || l.detail === OFF, detail: l.detail })),
    };
  });
  return { checks, problems: checks.filter((c) => c.state === "bad"), at: checks.reduce((newest, c) => (c.at > newest ? c.at : newest), null) };
}

// The whole page in one sentence.
function headline({ problems, at }, now) {
  if (!at) return { state: "unknown", says: "Nothing has been checked yet", todo: `${RUN_JOBS}.` };
  if (now - at > STALE) return { state: "stale", says: `The last check was ${ago(at, now)}`, todo: `${RUN_JOBS}.` };
  return problems.length ? { state: "bad", says: `${count(problems.length, "thing needs", "things need")} attention`, todo: "" } : { state: "good", says: "Everything is working", todo: "" };
}

// The overview's line, or null when all is well.
export async function healthLine(now = new Date()) {
  const seen = await checked(1, now), { state, says, todo } = headline(seen, now);
  if (state === "good") return null;
  const [first, ...more] = seen.problems;
  return { title: state !== "bad" ? says : more.length ? says : first.detail.replace(/\.$/, ""), note: state === "bad" ? seen.problems.map((c) => c.label).join(", ") : todo, href: "/super/health" };
}

// The worker's words in plain ones.
const WHY = {
  "Delivery failed": "WhatsApp didn't accept it. Check the café's WhatsApp account first.",
  "Messaging adapter is unavailable": "The café switched WhatsApp on, but its account details are missing.",
  "Check ambiguous delivery before retrying": "It may have gone out already. Trying again can send it twice.",
  "Order unavailable": "The order doesn't exist any more. Drop it.",
};

async function failedMessages(page) {
  const [total, rows] = await Promise.all([
    prisma.outboxEvent.count({ where: FAILED }),
    prisma.outboxEvent.findMany({
      where: FAILED, orderBy: [{ failedAt: "desc" }, { id: "desc" }], skip: (page - 1) * PAGE, take: PAGE,
      select: { id: true, payload: true, attempts: true, lastError: true, createdAt: true, failedAt: true, tenant: { select: { name: true } } },
    }),
  ]);
  const orderOf = (e) => parseMap(e.payload).orderId, ids = rows.map(orderOf).filter((id) => typeof id === "string");
  const numbers = new Map((await prisma.order.findMany({ where: { id: { in: ids } }, select: { id: true, orderNo: true } })).map((o) => [o.id, o.orderNo]));
  return {
    total, page, pages: Math.max(1, Math.ceil(total / PAGE)),
    rows: rows.map((e) => ({
      id: e.id, cafe: e.tenant?.name || "Cravely", about: numbers.get(orderOf(e)) ? `Order ${numbers.get(orderOf(e))}` : "Order update", tries: e.attempts, since: e.createdAt, stopped: e.failedAt,
      why: WHY[e.lastError] || "Something went wrong while it was being sent.", error: tidy(e.lastError),
    })),
  };
}

export async function healthPage({ page = 1, now = new Date() } = {}) {
  const [seen, jobs, failed] = await Promise.all([checked(HISTORY, now), jobRuns(prisma), failedMessages(wholeNumber(page, { min: 1, max: 10_000, fallback: 1 }))]);
  // Problems first, the rest in its usual order.
  return { ...headline(seen, now), at: seen.at, checks: seen.checks.sort((a, b) => (b.state === "bad") - (a.state === "bad")), jobs, failed };
}

/* ------------------------------- Failed messages ------------------------------- */

const ACTS = {
  retry: { action: "health.retry", data: (now) => ({ failedAt: null, attempts: 0, nextRunAt: now, leaseUntil: null }) },
  drop: { action: "health.drop", data: (now) => ({ completedAt: now, leaseUntil: null }) },
};

// Sends a message again or gives it up. Of two people pressing at once, one is told.
export async function settleMessage(person, id, act, now = new Date()) {
  if (!Object.hasOwn(ACTS, act ?? "")) throw new AppError("Choose to try it again or to drop it.");
  const { action, data } = ACTS[act];
  await prisma.$transaction(async (tx) => {
    const event = await tx.outboxEvent.findUnique({ where: { id: text(id, 40) }, select: { id: true, tenantId: true, payload: true, lastError: true } });
    if (!event) throw notFound("That message");
    const { count: done } = await tx.outboxEvent.updateMany({ where: { id: event.id, ...FAILED }, data: data(now) });
    if (!done) throw new AppError("Somebody has already taken care of this message.", 409);
    // The worker never repeats a message that may have gone out. A person may decide to.
    if (act === "retry") await tx.message.updateMany({ where: { id: `paid-${parseMap(event.payload).orderId}`, status: "queued" }, data: { status: "failed" } });
    await recordAudit({ person, action, tenantId: event.tenantId, meta: { message: event.id, error: event.lastError }, tx });
  });
}
