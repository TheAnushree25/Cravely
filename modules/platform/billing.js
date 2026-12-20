import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { formatINR } from "@/lib/menu";
import { parseList, parseMap } from "@/modules/shared/json";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { withIdempotency } from "@/modules/shared/idempotency";
import { withLock } from "@/modules/shared/live";
import { addDays, dayRange, isDateStr, todayIst } from "@/modules/shared/time";
import { addMonths, addOnsOf, billTotal, endOfDay, fullDay, invoiceAmounts, invoiceLines, invoiceState, listPrice, METHODS, monthlyTotal, nextPeriod, nextRenewal, openAmount, subState } from "./billingRules";
import { planUsage } from "./limits";
import { platformSettings } from "./settings";
import { hold, refreshLate } from "./subscriptions";

/* ------------------------------- Issuing ------------------------------- */

// When a café began to pay: its last start or comeback. Bills go on from there.
const startMoves = { kind: { in: ["new", "reactivation"] }, delta: { gt: 0 } };
const paying = { status: { in: ["active", "past_due"] } };
const notVoid = { status: { not: "void" } };

// The next bill of a subscription: its days, its lines and its amounts.
function upcoming(sub, planName, { since, billedTo }, taxPct) {
  const lines = invoiceLines(planName, sub);
  return { ...nextPeriod({ cycle: sub.cycle, since: since || sub.startedAt, billedTo }), lines, ...invoiceAmounts(lines, taxPct) };
}

// Who can be billed, for which days and how much. The ones whose days have begun come first.
export async function nextInvoices(now = new Date()) {
  const [subs, names, billed, started, { invoice }] = await Promise.all([
    prisma.subscription.findMany({ where: paying, include: { tenant: { select: { name: true } } } }),
    prisma.plan.findMany({ select: { code: true, name: true } }),
    prisma.platformInvoice.groupBy({ by: ["tenantId"], where: notVoid, _max: { periodEnd: true } }),
    prisma.revenueMove.groupBy({ by: ["tenantId"], where: startMoves, _max: { at: true } }),
    platformSettings(),
  ]);
  const name = new Map(names.map((p) => [p.code, p.name])), last = new Map(billed.map((b) => [b.tenantId, b._max.periodEnd])), since = new Map(started.map((m) => [m.tenantId, m._max.at]));
  const today = todayIst(now);
  const cafes = subs.map((s) => {
    const next = upcoming(s, name.get(s.planCode) || s.planCode, { since: since.get(s.tenantId), billedTo: last.get(s.tenantId) }, invoice.taxPct);
    return { id: s.tenantId, name: s.tenant.name, cycle: s.cycle, ready: next.from <= today, ...next };
  }).filter((c) => c.total > 0).sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name));
  return { cafes, taxPct: invoice.taxPct, dueOn: addDays(today, invoice.dueDays), gstinMissing: invoice.taxPct > 0 && !invoice.gstin };
}

// One series a year without gaps: the number is taken and used in the same transaction, and
// the next one waits for it. Invoices are never deleted, so the highest number is the last.
async function nextNumber(tx, prefix, now) {
  const year = todayIst(now).slice(0, 4);
  await hold(tx, "invoice-number", year);
  const [{ last }] = await tx.$queryRaw`SELECT COALESCE(MAX(substring("no" from '[0-9]+$')::int), 0)::int AS last FROM "PlatformInvoice" WHERE "no" ~ ${`^[^-]+-${year}-[0-9]+$`}`;
  return `${prefix}-${year}-${String(last + 1).padStart(4, "0")}`;
}

// Bills one whole month or year at the price agreed with the café. Everything on the paper
// is copied, so an invoice never changes when a plan, an address or a tax rate does.
export async function issueInvoice(person, body) {
  const tenantId = text(body.tenantId, 60), { from, dueOn } = body, today = todayIst();
  if (!isDateStr(from) || from < addDays(today, -400) || from > addDays(today, 400)) throw new AppError("Choose the first day this invoice is for.");
  if (!isDateStr(dueOn) || dueOn < today || dueOn > addDays(today, 180)) throw new AppError("Choose a day to pay by, from today on.");
  if (!(await prisma.tenant.count({ where: { id: tenantId } }))) throw notFound("That café");

  return withIdempotency({ tenantId, scope: "platform", actorKey: person.id, operation: "invoice.issue", key: text(body.key, 80), payload: { tenantId, from, dueOn } }, async (tx) => {
    const now = new Date();
    await hold(tx, "subscription", tenantId);
    const cafe = await tx.tenant.findUnique({ where: { id: tenantId }, select: { name: true, slug: true, address: true, gstin: true, subscription: true } });
    const sub = cafe.subscription;
    if (!sub) throw new AppError("This café has no subscription yet.", 409);
    if (sub.status === "trialing") throw new AppError("This café is still on its trial. Start its paid plan first.", 409);
    if (sub.status === "cancelled") throw new AppError("This subscription is cancelled. Restart it first.", 409);

    const { to } = nextPeriod({ cycle: sub.cycle, since: dayRange(from).from });
    const period = { periodStart: dayRange(from).from, periodEnd: endOfDay(to) };
    const clash = await tx.platformInvoice.findFirst({ where: { tenantId, ...notVoid, periodStart: { lte: period.periodEnd }, periodEnd: { gte: period.periodStart } }, select: { no: true, periodStart: true, periodEnd: true } });
    if (clash) throw new AppError(`${clash.no} already covers ${fullDay(clash.periodStart)} to ${fullDay(clash.periodEnd)}.`, 409);

    const { invoice: ours } = await platformSettings(tx);
    const plan = await tx.plan.findUnique({ where: { code: sub.planCode }, select: { name: true } });
    const lines = invoiceLines(plan?.name || sub.planCode, sub);
    const { amount, tax, total } = invoiceAmounts(lines, ours.taxPct);
    if (!total) throw new AppError("This café pays ₹0, so there is nothing to bill.");

    const made = await tx.platformInvoice.create({
      data: {
        no: await nextNumber(tx, ours.prefix, now), tenantId, planCode: sub.planCode, ...period,
        amount, tax, total, amountPaise: amount * 100, taxPaise: tax * 100, totalPaise: total * 100, paidPaise: 0,
        billTo: JSON.stringify({ name: cafe.name, address: cafe.address || "", gstin: cafe.gstin || "", lines, taxPct: ours.taxPct }),
        issuer: JSON.stringify({ name: ours.issuer, address: ours.address, gstin: ours.gstin }),
        instructions: ours.instructions, issuedAt: now, dueAt: endOfDay(dueOn),
      },
    });
    await recordAudit({ tx, person, action: "billing.issue", target: made.no, tenantId, meta: { cafe: cafe.slug, total, from, to, dueOn } });
    return { id: made.id, no: made.no, total };
  });
}

/* ------------------------------ Collecting ----------------------------- */

const balance = (invoice, paid) => ({ id: invoice.id, no: invoice.no, paid, open: invoice.total - paid, status: paid >= invoice.total ? "paid" : "open" });

// Payments and voids of one invoice wait for each other, so the open amount they check is
// still true when they write.
export async function recordPayment(person, body) {
  const id = text(body.invoiceId, 60), { method, paidOn } = body, reference = text(body.reference, 80);
  const amount = wholeNumber(body.amount, { min: 1, max: 100_000_000 });
  if (amount === null) throw new AppError("Enter the amount in whole rupees.");
  if (!Object.hasOwn(METHODS, String(method))) throw new AppError("Choose how it was paid.");
  if (!reference && method !== "cash") throw new AppError("Enter the payment's reference, so it can be found again.");
  if (!isDateStr(paidOn) || paidOn > todayIst()) throw new AppError("Choose the day the money came in.");
  const found = await prisma.platformInvoice.findUnique({ where: { id }, select: { tenantId: true } });
  if (!found) throw notFound("That invoice");
  const key = text(body.key, 80);

  return withIdempotency({ tenantId: found.tenantId, scope: "platform", actorKey: person.id, operation: "invoice.pay", key, payload: { id, amount, method, reference, paidOn } }, async (tx) => {
    await hold(tx, "invoice", id);
    const invoice = await tx.platformInvoice.findUnique({ where: { id }, include: { payments: true } });
    const before = invoice.payments.reduce((sum, p) => sum + p.amount, 0);
    const same = reference && invoice.payments.find((p) => p.method === method && p.reference.toLowerCase() === reference.toLowerCase());
    if (same) {
      if (same.amount === amount && todayIst(same.paidAt) === paidOn) return { ...balance(invoice, before), paymentId: same.id, again: true };
      throw new AppError(`This reference is already on this invoice, for ${formatINR(same.amount)} on ${fullDay(same.paidAt)}.`, 409);
    }
    if (invoice.status === "void") throw new AppError("This invoice is void, so it can't take a payment.", 409);
    if (before >= invoice.total) throw new AppError("This invoice is already paid.", 409);
    if (amount > invoice.total - before) throw new AppError(`Only ${formatINR(invoice.total - before)} is still open on this invoice.`);

    const payment = await tx.platformPayment.create({
      data: { invoiceId: id, amount, amountPaise: amount * 100, method, reference, paidAt: dayRange(paidOn).from, recordedBy: person.email, actorRole: person.role, idempotencyKey: key },
    });
    const now = balance(invoice, before + amount);
    await tx.platformInvoice.update({ where: { id }, data: { paid: now.paid, paidPaise: now.paid * 100, status: now.status } });
    await refreshLate({ db: tx, tenantId: invoice.tenantId });
    await recordAudit({ tx, person, action: "billing.collect", target: invoice.no, tenantId: invoice.tenantId, meta: { amount, method, reference, paidOn, open: now.open } });
    return { ...now, paymentId: payment.id };
  });
}

export async function voidInvoice(person, id, body) {
  const reason = text(body.reason, 300);
  if (!reason) throw new AppError("Say why this invoice is void.");
  return withLock("invoice", id, async (tx) => {
    const invoice = await tx.platformInvoice.findUnique({ where: { id }, select: { no: true, tenantId: true, status: true, voidReason: true, _count: { select: { payments: true } } } });
    if (!invoice) throw notFound("That invoice");
    if (invoice._count.payments) throw new AppError("This invoice has a payment on it, so it can't be made void.", 409);
    if (invoice.status === "void" && invoice.voidReason === reason) return { status: "void" };
    if (invoice.status !== "open") throw new AppError(`This invoice is already ${invoice.status}.`, 409);
    await tx.platformInvoice.update({ where: { id }, data: { status: "void", voidedAt: new Date(), voidReason: reason } });
    await refreshLate({ db: tx, tenantId: invoice.tenantId });
    await recordAudit({ tx, person, action: "billing.void", target: invoice.no, tenantId: invoice.tenantId, meta: { reason } });
    return { status: "void" };
  });
}

/* ------------------------------- Reading ------------------------------- */

// An invoice as it was written. Rows from before only kept plain text, so those fall back to
// what is known. `tenantId` limits it to one café's own invoices.
export async function invoiceOf(id, tenantId) {
  const i = await prisma.platformInvoice.findFirst({
    where: { id: String(id), ...(tenantId ? { tenantId } : {}) },
    include: { tenant: { select: { name: true } }, payments: { orderBy: [{ paidAt: "asc" }, { id: "asc" }] } },
  });
  if (!i) throw notFound("That invoice");
  const to = parseMap(i.billTo), by = parseMap(i.issuer), lines = parseList(to.lines);
  return {
    id: i.id, no: i.no, tenantId: i.tenantId, cafe: i.tenant.name, state: invoiceState(i),
    billTo: { name: to.name || i.tenant.name, address: to.address || "", gstin: to.gstin || "" },
    issuer: { name: by.name || "Cravely", address: by.address || "", gstin: by.gstin || "" },
    from: i.periodStart, to: i.periodEnd, issuedAt: i.issuedAt, dueAt: i.dueAt, voidedAt: i.voidedAt, voidReason: i.voidReason,
    lines: lines.length ? lines : [{ label: `${i.planCode} plan`, amount: i.amount }], amount: i.amount, taxPct: to.taxPct ?? null, tax: i.tax, total: i.total, paid: i.paid, open: openAmount(i),
    instructions: i.instructions,
    payments: i.payments.map((p) => ({ id: p.id, amount: p.amount, method: p.method, reference: p.reference, paidAt: p.paidAt, ...(tenantId ? {} : { by: p.recordedBy }) })),
  };
}

const PAGE = 25;
const pageOf = (value) => wholeNumber(value, { min: 1, max: 10_000, fallback: 1 });
const paged = (rows, total, page) => ({ rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE)) });

// "2026-12" -> that month in India, for the books.
const inMonth = (month, field) => (isDateStr(`${month}-01`) ? { [field]: { gte: dayRange(`${month}-01`).from, lt: dayRange(addMonths(`${month}-01`, 1)).from } } : {});
const matching = (q) => { const s = text(q, 60); return s ? { OR: [{ no: { contains: s, mode: "insensitive" } }, { tenant: { name: { contains: s, mode: "insensitive" } } }] } : {}; };

const invoiceWhere = ({ state = "open", q, month }) => ({
  ...({ open: { status: "open" }, overdue: { status: "open", dueAt: { lt: new Date() } }, paid: { status: "paid" }, void: { status: "void" } }[state] || {}),
  ...inMonth(month, "issuedAt"), ...matching(q),
});
// What is owed shows the longest overdue first, everything else the newest.
const invoiceOrder = ({ state = "open" }) => (["open", "overdue"].includes(state) ? [{ dueAt: "asc" }, { id: "asc" }] : [{ issuedAt: "desc" }, { id: "desc" }]);
const row = (i) => ({ id: i.id, no: i.no, cafe: i.tenant.name, state: invoiceState(i), amount: i.amount, tax: i.tax, total: i.total, paid: i.paid, open: openAmount(i), issuedAt: i.issuedAt, dueAt: i.dueAt, from: i.periodStart, to: i.periodEnd });

export async function listInvoices(filter) {
  const page = pageOf(filter.page), where = invoiceWhere(filter);
  const [rows, total] = await Promise.all([
    prisma.platformInvoice.findMany({ where, include: { tenant: { select: { name: true } } }, orderBy: invoiceOrder(filter), skip: (page - 1) * PAGE, take: PAGE }),
    prisma.platformInvoice.count({ where }),
  ]);
  return paged(rows.map(row), total, page);
}

const paymentWhere = ({ q, month }) => ({ invoice: matching(q), ...inMonth(month, "paidAt") });
const paymentInclude = { invoice: { select: { no: true, tenant: { select: { name: true } } } } };
const paymentRow = (p) => ({ id: p.id, invoiceId: p.invoiceId, no: p.invoice.no, cafe: p.invoice.tenant.name, amount: p.amount, method: p.method, reference: p.reference, paidAt: p.paidAt, by: p.recordedBy });

export async function listPayments(filter) {
  const page = pageOf(filter.page), where = paymentWhere(filter);
  const [rows, total] = await Promise.all([
    prisma.platformPayment.findMany({ where, include: paymentInclude, orderBy: [{ paidAt: "desc" }, { id: "desc" }], skip: (page - 1) * PAGE, take: PAGE }),
    prisma.platformPayment.count({ where }),
  ]);
  return paged(rows.map(paymentRow), total, page);
}

const EXPORT_MAX = 20_000;
export const allInvoices = async (filter) =>
  (await prisma.platformInvoice.findMany({ where: invoiceWhere(filter), include: { tenant: { select: { name: true } } }, orderBy: invoiceOrder(filter), take: EXPORT_MAX })).map(row);
export const allPayments = async (filter) =>
  (await prisma.platformPayment.findMany({ where: paymentWhere(filter), include: paymentInclude, orderBy: [{ paidAt: "desc" }, { id: "desc" }], take: EXPORT_MAX })).map(paymentRow);

// The figures on top of the billing page.
export async function owedToUs(now = new Date()) {
  const sum = (where) => prisma.platformInvoice.aggregate({ where, _sum: { total: true, paid: true } }).then(({ _sum }) => (_sum.total || 0) - (_sum.paid || 0));
  const [owed, overdue, cafes, next] = await Promise.all([
    sum({ status: "open" }), sum({ status: "open", dueAt: { lt: now } }),
    prisma.platformInvoice.findMany({ where: { status: "open" }, distinct: ["tenantId"], select: { tenantId: true } }),
    nextInvoices(now),
  ]);
  return { owed, overdue, cafes: cafes.length, toBill: next.cafes.filter((c) => c.ready).length };
}

/* --------------------------- The café's own page --------------------------- */

// What do we pay, until when, and how do we pay. Only this café, also while it is suspended.
export async function cafePlan(tenantId, now = new Date()) {
  const [cafe, usage, plans, invoices, billed, started, { invoice: ours }] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { status: true, subscription: true } }),
    planUsage(tenantId),
    prisma.plan.findMany({ where: { active: true }, orderBy: [{ sort: "asc" }, { code: "asc" }] }),
    prisma.platformInvoice.findMany({ where: { tenantId }, include: { tenant: { select: { name: true } } }, orderBy: [{ issuedAt: "desc" }, { id: "desc" }], take: 60 }),
    prisma.platformInvoice.aggregate({ where: { tenantId, ...notVoid }, _max: { periodEnd: true } }),
    prisma.revenueMove.aggregate({ where: { tenantId, ...startMoves }, _max: { at: true } }),
    platformSettings(),
  ]);
  const sub = cafe.subscription, rows = invoices.map(row), name = usage.plan?.name || sub?.planCode;
  const due = rows.filter((i) => i.open > 0).sort((a, b) => a.dueAt - b.dueAt);
  const state = sub && subState(sub, due[0]?.state === "overdue", now);
  // After a trial the first bill starts the day after it.
  const after = state === "trialing" ? { since: sub.trialEndsAt ? new Date(sub.trialEndsAt.getTime() + 1) : now } : { since: started._max.at, billedTo: billed._max.periodEnd };
  const next = ["trialing", "active", "past_due"].includes(state) ? upcoming(sub, name, after, ours.taxPct) : null;
  return {
    suspended: cafe.status === "suspended",
    plan: sub && {
      name, state, cycle: sub.cycle, addOns: addOnsOf(sub), monthly: monthlyTotal(sub), bill: billTotal(sub),
      trialEndsAt: sub.trialEndsAt, renews: nextRenewal(sub, now), cancelledAt: sub.cancelledAt,
    },
    usage: { outlets: usage.outlets, staff: usage.staff },
    due: due.length ? { open: due.reduce((sum, i) => sum + i.open, 0), count: due.length, first: due[0] } : null,
    next: next?.total ? { on: next.from, total: next.total, begun: next.from <= todayIst(now) } : null,
    howToPay: due[0] ? invoices.find((i) => i.id === due[0].id).instructions || ours.instructions : ours.instructions,
    plans: plans.map((p) => ({ code: p.code, name: p.name, price: p.price, yearly: listPrice(p, "annual"), maxBranches: p.maxBranches, maxStaff: p.maxStaff, mine: p.code === sub?.planCode })),
    invoices: rows,
  };
}
