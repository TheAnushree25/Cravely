import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { parseMap } from "@/modules/shared/json";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { withLock } from "@/modules/shared/live";
import { addDays, dayRange, isDateStr, todayIst } from "@/modules/shared/time";
import { addMonths, addOnsOf, billTotal, CYCLES, endOfDay, isCycle, listPrice, monthlyTotal, moveKind, nextRenewal, revenueOf, subState } from "./billingRules";
import { planUsage } from "./limits";

const MAX_TRIAL_DAYS = 180;

// Waits for everyone else working on the same thing, inside a transaction that already runs.
// withLock(scope, id) takes the same lock.
export const hold = (tx, scope, id) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${scope}:${id}`}, 0))`;

async function planFor(tx, code, { current = null } = {}) {
  const plan = await tx.plan.findUnique({ where: { code: String(code || "") } });
  if (!plan) throw new AppError("Choose a plan.");
  if (!plan.active && plan.code !== current) throw new AppError(`The ${plan.name} plan is no longer offered.`);
  return plan;
}

const renewal = (cycle, now) => dayRange(addMonths(todayIst(now), CYCLES[cycle].months)).from;

// A café's first subscription, as part of the transaction that sets the café up. A trial
// writes a "new" movement of 0; the money arrives as "new" when the café starts to pay.
export async function startSubscription(tx, { tenantId, planCode, cycle = "monthly", trialDays = 0, person = null }) {
  const now = new Date();
  const days = wholeNumber(trialDays, { max: MAX_TRIAL_DAYS });
  if (days === null) throw new AppError(`A trial can last up to ${MAX_TRIAL_DAYS} days.`);
  if (!isCycle(cycle)) throw new AppError("Choose monthly or yearly.");
  const plan = await planFor(tx, planCode);
  await hold(tx, "subscription", tenantId);
  const cafe = await tx.tenant.findUnique({ where: { id: tenantId }, select: { slug: true, subscription: { select: { id: true } } } });
  if (!cafe) throw notFound("That café");
  if (cafe.subscription) throw new AppError("This café already has a subscription.", 409);

  const price = listPrice(plan, cycle);
  const sub = await tx.subscription.create({
    data: {
      tenantId, planCode: plan.code, cycle, price, pricePaise: price * 100, startedAt: now,
      ...(days ? { status: "trialing", trialEndsAt: endOfDay(addDays(todayIst(now), days)) } : { status: "active", renewsAt: renewal(cycle, now) }),
    },
  });
  await tx.tenant.update({ where: { id: tenantId }, data: { plan: plan.code } });
  await tx.revenueMove.create({ data: { tenantId, kind: "new", delta: revenueOf(sub), planCode: plan.code, sourceKey: `${sub.id}:1`, at: now } });
  await recordAudit({ tx, person, action: "subscription.start", target: cafe.slug, tenantId, meta: { plan: plan.code, cycle, price, trialDays: days } });
  return sub;
}

/* ------------------------------- Changes ------------------------------- */

// Everything that happens to a running subscription goes through here: one at a time, on the
// version the person was looking at, with its revenue movement and its audit entry.
const changing = (person, tenantId, version, work) => withLock("subscription", tenantId, async (tx) => {
  const now = new Date();
  const sub = await tx.subscription.findUnique({ where: { tenantId }, include: { tenant: { select: { slug: true } } } });
  if (!sub) throw notFound("That subscription");
  if (sub.version !== Number(version)) throw new AppError("Someone changed this subscription a moment ago. Check it and try again.", 409);

  const { data, action, meta } = await work(tx, sub, now);
  const next = await tx.subscription.update({ where: { tenantId }, data: { ...data, version: { increment: 1 } } });
  const before = revenueOf(sub), after = revenueOf(next);
  const paidBefore = before === 0 && after > 0 && !!(await tx.revenueMove.findFirst({ where: { tenantId, delta: { gt: 0 } }, select: { id: true } }));
  const kind = moveKind(before, after, paidBefore);
  if (kind) await tx.revenueMove.create({ data: { tenantId, kind, delta: after - before, planCode: next.planCode, sourceKey: `${sub.id}:${next.version}`, at: now } });
  if (next.planCode !== sub.planCode) await tx.tenant.update({ where: { id: tenantId }, data: { plan: next.planCode } });
  if (next.status === "active") await tx.tenant.updateMany({ where: { id: tenantId, status: "trial" }, data: { status: "active" } });
  await recordAudit({ tx, person, action, target: sub.tenant.slug, tenantId, meta: { ...meta, ...(kind ? { revenue: after - before } : {}) } });
  return { version: next.version, status: next.status };
});

const pickPrice = (value, usual) => {
  if (value === undefined || value === null || value === "") return usual;
  const price = wholeNumber(value, { max: 1_000_000 });
  if (price === null) throw new AppError("Enter the price in whole rupees.");
  return price;
};

// Plan, cycle, add-ons and price from a form. Whatever stays the same keeps the price that
// was agreed with this café; whatever is new takes today's list price.
async function terms(tx, sub, body) {
  const cycle = body.cycle ?? sub.cycle;
  if (!isCycle(cycle)) throw new AppError("Choose monthly or yearly.");
  const plan = await planFor(tx, body.planCode ?? sub.planCode, { current: sub.planCode });
  const same = plan.code === sub.planCode && cycle === sub.cycle;
  const price = pickPrice(body.price, same ? sub.price : listPrice(plan, cycle));
  const had = addOnsOf(sub), offered = addOnsOf(plan);
  const keys = Array.isArray(body.addOns) ? [...new Set(body.addOns.map(String))] : had.map((a) => a.key);
  const addOns = keys.map((key) => had.find((a) => a.key === key) || offered.find((a) => a.key === key) || null);
  if (addOns.includes(null)) throw new AppError("One of those add-ons doesn't exist any more. Refresh and choose again.");
  return { planCode: plan.code, cycle, price, pricePaise: price * 100, addOns: JSON.stringify(addOns) };
}

const facts = (t) => ({ plan: t.planCode, cycle: t.cycle, price: t.price, addOns: addOnsOf(t).map((a) => a.key) });

export const changeTerms = (person, tenantId, body) => changing(person, tenantId, body.version, async (tx, sub, now) => {
  if (sub.status === "cancelled") throw new AppError("This subscription is cancelled. Restart it first.", 409);
  const next = await terms(tx, sub, body);
  const from = facts(sub), to = facts(next);
  if (JSON.stringify(from) === JSON.stringify(to)) throw new AppError("That is what this café already has.");
  // A new cycle begins where the running one ends.
  const renews = next.cycle !== sub.cycle && nextRenewal(sub, now);
  return { data: { ...next, ...(renews ? { renewsAt: dayRange(renews).from } : {}) }, action: "subscription.change", meta: { from, to, note: text(body.note, 300) } };
});

// The trial is over and the café starts to pay.
export const startPaying = (person, tenantId, body) => changing(person, tenantId, body.version, async (tx, sub, now) => {
  if (sub.status !== "trialing") throw new AppError("This café is not on a trial.", 409);
  const ended = sub.trialEndsAt && sub.trialEndsAt < now ? sub.trialEndsAt : now;
  return { data: { status: "active", trialEndsAt: ended, renewsAt: renewal(sub.cycle, now) }, action: "subscription.activate", meta: facts(sub) };
});

export const extendTrial = (person, tenantId, body) => changing(person, tenantId, body.version, async (tx, sub, now) => {
  if (sub.status !== "trialing") throw new AppError("This café is not on a trial.", 409);
  const day = isDateStr(body.until) ? body.until : null, today = todayIst(now);
  if (!day || day < today || (sub.trialEndsAt && day <= todayIst(sub.trialEndsAt))) throw new AppError("Choose a later day for the trial to end.");
  if (day > addDays(today, MAX_TRIAL_DAYS)) throw new AppError(`Choose a day within the next ${MAX_TRIAL_DAYS} days.`);
  return { data: { trialEndsAt: endOfDay(day) }, action: "subscription.trial", meta: { from: sub.trialEndsAt ? todayIst(sub.trialEndsAt) : null, to: day } };
});

export const cancelSubscription = (person, tenantId, body) => changing(person, tenantId, body.version, async (tx, sub, now) => {
  if (sub.status === "cancelled") throw new AppError("This subscription is already cancelled.", 409);
  const reason = text(body.reason, 300);
  if (!reason) throw new AppError("Say why, in a few words.");
  return { data: { status: "cancelled", cancelledAt: now, renewsAt: null }, action: "subscription.cancel", meta: { reason, plan: sub.planCode } };
});

// A café that comes back agrees its terms again, starting from what it had.
export const restartSubscription = (person, tenantId, body) => changing(person, tenantId, body.version, async (tx, sub, now) => {
  if (sub.status !== "cancelled") throw new AppError("This subscription is still running.", 409);
  const next = await terms(tx, sub, body);
  return { data: { ...next, status: "active", cancelledAt: null, renewsAt: renewal(next.cycle, now) }, action: "subscription.restart", meta: facts(next) };
});

// "Payment late" follows the invoices. Runs after every payment and void, and for all cafés
// as a daily job, because nothing happens by itself on the day an invoice becomes overdue.
export async function refreshLate({ db = prisma, now = new Date(), tenantId } = {}) {
  const only = tenantId ? { tenantId } : {}, overdue = { status: "open", dueAt: { lt: now } };
  const late = await db.subscription.updateMany({ where: { ...only, status: "active", tenant: { invoices: { some: overdue } } }, data: { status: "past_due" } });
  const fine = await db.subscription.updateMany({ where: { ...only, status: "past_due", tenant: { invoices: { none: overdue } } }, data: { status: "active" } });
  return late.count + fine.count ? `${late.count} late, ${fine.count} settled` : undefined;
}

/* ------------------------------- Reading ------------------------------- */
const PAGE = 25;
const overdueNow = () => ({ status: "open", dueAt: { lt: new Date() } });

const shape = (sub, overdue, names) => ({
  tenantId: sub.tenantId, cafe: sub.tenant.name, plan: names.get(sub.planCode) || sub.planCode, planCode: sub.planCode, cycle: sub.cycle, price: sub.price, addOns: addOnsOf(sub),
  monthly: monthlyTotal(sub), bill: billTotal(sub), state: subState(sub, overdue), version: sub.version,
  trialEndsAt: sub.trialEndsAt, renews: nextRenewal(sub), cancelledAt: sub.cancelledAt,
});

const paying = { status: { in: ["active", "past_due"] } };
const inState = (state) => ({
  trialing: { status: "trialing", OR: [{ trialEndsAt: null }, { trialEndsAt: { gte: new Date() } }] },
  trial_over: { status: "trialing", trialEndsAt: { lt: new Date() } },
  active: { ...paying, tenant: { invoices: { none: overdueNow() } } },
  past_due: { ...paying, tenant: { invoices: { some: overdueNow() } } },
  cancelled: { status: "cancelled" },
}[state] || {});

const subWhere = ({ q, state }) => ({ AND: [inState(state), { tenant: { name: { contains: text(q, 60), mode: "insensitive" } } }] });
const subInclude = { tenant: { select: { name: true } } };
const byName = [{ tenant: { name: "asc" } }, { id: "asc" }];

async function shapeAll(rows) {
  const [late, plans] = await Promise.all([
    prisma.platformInvoice.findMany({ where: { tenantId: { in: rows.map((r) => r.tenantId) }, ...overdueNow() }, distinct: ["tenantId"], select: { tenantId: true } }),
    prisma.plan.findMany({ select: { code: true, name: true } }),
  ]);
  const ids = new Set(late.map((i) => i.tenantId)), names = new Map(plans.map((p) => [p.code, p.name]));
  return rows.map((r) => shape(r, ids.has(r.tenantId), names));
}

export async function listSubscriptions(filter) {
  const page = wholeNumber(filter.page, { min: 1, max: 10_000, fallback: 1 });
  const where = subWhere(filter);
  const [rows, total] = await Promise.all([
    prisma.subscription.findMany({ where, include: subInclude, orderBy: byName, skip: (page - 1) * PAGE, take: PAGE }),
    prisma.subscription.count({ where }),
  ]);
  return { rows: await shapeAll(rows), total, page, pages: Math.max(1, Math.ceil(total / PAGE)) };
}

export const allSubscriptions = async (filter) =>
  shapeAll(await prisma.subscription.findMany({ where: subWhere(filter), include: subInclude, orderBy: byName, take: 20_000 }));

const EVENTS = {
  "subscription.start": "Started", "subscription.change": "Changed", "subscription.trial": "Trial extended", "subscription.activate": "Started to pay",
  "subscription.cancel": "Cancelled", "subscription.restart": "Restarted",
};

// Everything the platform team needs to look after one café's subscription.
export async function subscriptionOf(tenantId) {
  const cafe = await prisma.tenant.findUnique({ where: { id: String(tenantId) }, select: { id: true, name: true, slug: true, status: true, subscription: true } });
  if (!cafe) throw notFound("That café");
  const [usage, plans, overdue, log] = await Promise.all([
    planUsage(cafe.id),
    prisma.plan.findMany({ where: { OR: [{ active: true }, { code: cafe.subscription?.planCode || "" }] }, orderBy: [{ sort: "asc" }, { code: "asc" }] }),
    prisma.platformInvoice.count({ where: { tenantId: cafe.id, ...overdueNow() } }),
    prisma.auditLog.findMany({ where: { tenantId: cafe.id, action: { in: Object.keys(EVENTS) } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20, select: { id: true, action: true, actorEmail: true, meta: true, createdAt: true } }),
  ]);
  const names = new Map(plans.map((p) => [p.code, p.name]));
  return {
    cafe: { id: cafe.id, name: cafe.name, slug: cafe.slug, status: cafe.status },
    subscription: cafe.subscription && shape({ ...cafe.subscription, tenant: cafe }, overdue > 0, names),
    usage,
    plans: plans.map((p) => ({ code: p.code, name: p.name, price: p.price, yearly: listPrice(p, "annual"), addOns: addOnsOf(p) })),
    history: log.map((l) => ({ id: l.id, what: EVENTS[l.action], by: l.actorEmail, at: l.createdAt, meta: parseMap(l.meta) })),
  };
}
