// Recurring revenue, worked out from the ledger of movements, the subscriptions and the plans.
// No database in here. Amounts are whole paise a month, and a month begins at midnight in India.
import { percentOf } from "@/modules/reporting/periods";
import { istInstant, todayIst } from "@/modules/shared/time";
import { addMonths, revenueOf } from "../billingRules";

export const KINDS = ["new", "expansion", "reactivation", "contraction", "churn"];

// How many months the analytics page can show, and after how many months it looks again at the
// cafés that began to pay in one of them.
export const SPANS = { 3: [1], 6: [1, 3], 12: [3, 6] };

/* -------------------------------- Months -------------------------------- */
export const monthOf = (at) => todayIst(at).slice(0, 7); // "2026-12"
export const shiftMonth = (month, n) => addMonths(`${month}-01`, n).slice(0, 7);
export const monthStart = (month) => istInstant(`${month}-01`);
export const monthsEnding = (month, count) => Array.from({ length: count }, (_, i) => shiftMonth(month, i + 1 - count));

const named = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", month: "short", year: "numeric" });
export const monthLabel = (month) => named.format(monthStart(month));

/* ------------------------------ The ledger ------------------------------ */

// All movements, oldest first. A café that already paid before movements were written down
// gets one opening entry on the day its subscription began, for the part of its price the
// written ones don't explain. So the total today is always what the subscriptions add up to.
export function ledgerOf(moves, subs) {
  const written = new Map();
  for (const m of moves) written.set(m.tenantId, (written.get(m.tenantId) || 0) + m.delta);
  const opening = subs.map((s) => ({ tenantId: s.tenantId, kind: "new", delta: revenueOf(s) - (written.get(s.tenantId) || 0), at: s.startedAt }));
  return [...opening.filter((m) => m.delta > 0), ...moves]
    .map(({ tenantId, kind, delta, at }) => ({ tenantId, kind, paise: delta * 100, at: new Date(at) }))
    .sort((a, b) => a.at - b.at);
}

// Monthly recurring revenue just before an instant.
export const mrrAt = (ledger, at) => ledger.reduce((sum, m) => (m.at < at ? sum + m.paise : sum), 0);

// What each café paid a month just before an instant: Map(café -> paise), payers only.
export function payingAt(ledger, at) {
  const paid = new Map();
  for (const m of ledger) if (m.at < at) paid.set(m.tenantId, (paid.get(m.tenantId) || 0) + m.paise);
  return new Map([...paid].filter(([, paise]) => paise > 0));
}

// One row per month, quiet ones too. Opening plus the five columns is the closing amount, and
// a month opens where the one before it closed.
export function movements(ledger, months) {
  const rows = new Map(months.map((month) => [month, { month, ...Object.fromEntries(KINDS.map((kind) => [kind, 0])) }]));
  for (const m of ledger) {
    const row = rows.get(monthOf(m.at));
    if (row) row[m.kind] += m.paise;
  }
  let opening = mrrAt(ledger, monthStart(months[0]));
  return [...rows.values()].map((row) => {
    const net = KINDS.reduce((sum, kind) => sum + row[kind], 0);
    const done = { ...row, opening, net, closing: opening + net };
    opening = done.closing;
    return done;
  });
}

// For a chart: what came in at the end of each month. Null before the first subscription,
// because nothing known isn't the same as nothing earned.
export const monthEnds = (ledger, months) =>
  movements(ledger, months).map(({ month, closing }) => ({ month, paise: ledger.length && month >= monthOf(ledger[0].at) ? closing : null }));

// Of what the cafés paying at `from` paid then, how much still comes in at `to`, in whole
// percent. `net` counts their upgrades, `gross` doesn't. Null when nobody paid yet.
export function retention(ledger, from, to) {
  const then = payingAt(ledger, from), now = payingAt(ledger, to);
  let start = 0, net = 0, gross = 0;
  for (const [cafe, paise] of then) {
    const left = now.get(cafe) || 0;
    start += paise; net += left; gross += Math.min(paise, left);
  }
  return start ? { net: percentOf(net, start), gross: percentOf(gross, start) } : null;
}

/* --------------------------- Plans and trials --------------------------- */

// What each plan brings in, in the plans' own order. A plan on offer is listed even when no
// café is on it. A trial counts as a café that brings in nothing yet.
export function planMix(plans, subs) {
  const rows = new Map(plans.map((p) => [p.code, { code: p.code, name: p.name, offered: p.active, cafes: 0, trials: 0, paise: 0 }]));
  for (const s of subs) {
    if (s.status === "cancelled") continue;
    if (!rows.has(s.planCode)) rows.set(s.planCode, { code: s.planCode, name: s.planCode, offered: false, cafes: 0, trials: 0, paise: 0 });
    const row = rows.get(s.planCode);
    row[s.status === "trialing" ? "trials" : "cafes"]++;
    row.paise += revenueOf(s) * 100;
  }
  return [...rows.values()].filter((r) => r.offered || r.cafes || r.trials);
}

// What became of the trials that began since `from`. A café that paid once has converted, also
// when it left later. `rate` only looks at trials that are over, so running ones don't lower it.
export function trialFunnel(subs, ledger, from, now) {
  const paid = new Set(ledger.filter((m) => m.paise > 0).map((m) => m.tenantId));
  const out = { started: 0, converted: 0, ended: 0, running: 0 };
  for (const s of subs) {
    if ((s.status !== "trialing" && !s.trialEndsAt) || new Date(s.startedAt) < from) continue;
    out.started++;
    if (paid.has(s.tenantId) || ["active", "past_due"].includes(s.status)) out.converted++;
    else if (s.status === "cancelled" || (s.trialEndsAt && new Date(s.trialEndsAt) <= now)) out.ended++;
    else out.running++;
  }
  return { ...out, rate: percentOf(out.converted, out.converted + out.ended) };
}

/* -------------------------------- Cohorts -------------------------------- */

// Cafés by the month they first paid, and how many of them still pay `marks` months later and
// now. Null while a month isn't over: too early to say is something else than nobody stayed.
export function cohorts(ledger, months, marks, now) {
  const began = new Map();
  for (const m of ledger) if (m.paise > 0 && !began.has(m.tenantId)) began.set(m.tenantId, monthOf(m.at));
  return months.map((month) => {
    const cafes = [...began].filter(([, first]) => first === month).map(([cafe]) => cafe);
    const left = (at) => { const paying = payingAt(ledger, at); return cafes.filter((cafe) => paying.has(cafe)).length; };
    const after = marks.map((n) => { const end = monthStart(shiftMonth(month, n + 1)); return end <= now ? left(end) : null; });
    return { month, cafes: cafes.length, after, now: left(now) };
  });
}
