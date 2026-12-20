// The numbers behind /super/analytics. Monthly income comes from the subscriptions and their
// movements, café sales from the daily rollups. The two are never added up: the first is paid
// to us, the second to the cafés.
import { prisma } from "@/lib/db";
import { llmComplete, llmEnabled } from "@/lib/llm";
import { sharedLimit } from "@/lib/rateLimit";
import { change } from "@/modules/reporting/periods";
import { AppError } from "@/modules/shared/errors";
import { addDays, dayRange, todayIst } from "@/modules/shared/time";
import { platformAi } from "../settings";
import { cohorts, ledgerOf, monthEnds, monthOf, monthsEnding, monthStart, movements, payingAt, planMix, retention, shiftMonth, SPANS, trialFunnel } from "./mrr";
import { lastRollUp, salesByMonth, topCafes, totalOf } from "./rollup";

export async function books(db = prisma) {
  const [moves, subs, plans] = await Promise.all([
    db.revenueMove.findMany({ select: { tenantId: true, kind: true, delta: true, at: true }, orderBy: { at: "asc" } }),
    db.subscription.findMany({ select: { tenantId: true, planCode: true, status: true, price: true, addOns: true, startedAt: true, trialEndsAt: true } }),
    db.plan.findMany({ select: { code: true, name: true, active: true }, orderBy: [{ sort: "asc" }, { code: "asc" }] }),
  ]);
  return { ledger: ledgerOf(moves, subs), subs, plans };
}

// `asked` is one of SPANS. Amounts are paise. What is compared is compared with the same stretch
// right before, and café sales only over days that are over, so a morning never counts as a day.
export async function analytics(asked, now = new Date()) {
  const span = Object.hasOwn(SPANS, asked ?? "") ? Number(asked) : 6;
  const months = monthsEnding(monthOf(now), span), start = monthStart(months[0]), earlier = monthStart(shiftMonth(months[0], -span));
  const today = todayIst(now), first = `${months[0]}-01`, days = Math.round((dayRange(today).from - start) / 86_400_000);
  const [{ ledger, subs, plans }, sales, finished, before, top, countedAt, account] = await Promise.all([
    books(), salesByMonth(first, today, { now }), salesByMonth(first, addDays(today, -1), { now }), salesByMonth(addDays(first, -days), addDays(first, -1), { now }),
    topCafes(first, today, { now }), lastRollUp(), platformAi(),
  ]);
  const rows = movements(ledger, months).map((r) => ({ ...r, paying: payingAt(ledger, monthStart(shiftMonth(r.month, 1))).size }));
  const income = rows.at(-1).closing, kept = retention(ledger, start, now), total = totalOf(sales);
  return {
    span, first, countedAt, ai: !!account || llmEnabled(),
    income: { paise: income, change: change(income, rows[0].opening) },
    paying: { now: payingAt(ledger, now).size, before: payingAt(ledger, start).size },
    kept: kept && { ...kept, before: retention(ledger, earlier, start)?.net ?? null },
    sales: total && { ...total, change: change(totalOf(finished)?.paise ?? null, totalOf(before)?.paise) },
    rows, line: monthEnds(ledger, months), plans: planMix(plans, subs), trials: trialFunnel(subs, ledger, start, now),
    marks: SPANS[span], cohorts: cohorts(ledger, months, SPANS[span], now).filter((c) => c.cafes),
    salesLine: months.map((month) => ({ month, paise: null, orders: null, ...sales.get(month) })), top,
  };
}

const ASK = "You help the owners of a company that sells ordering software to cafés in India. From the figures, write three short sentences in plain English: " +
  "what went well, what to watch, and what to do next. One sentence per line, no headings, no lists, no jargon. Use only these figures. Amounts are rupees.";

// The same numbers in three sentences, from the platform's AI account. Only totals are sent:
// no café's name and no person.
export async function inWords(person, asked, { now = new Date(), ask = llmComplete } = {}) {
  const account = await platformAi();
  if (!account && !llmEnabled()) throw new AppError("Add an AI account in Settings first.", 409);
  if (!(await sharedLimit(`analytics-words:${person.id}`, { limit: 10, windowMs: 3_600_000 })).ok) throw new AppError("That's enough for now. Try again in an hour.", 429);
  const a = await analytics(asked, now), rupees = (paise) => (paise === null ? null : paise / 100);
  const facts = {
    months: a.span, monthlyIncome: rupees(a.income.paise), incomeChangePercent: a.income.change, cafesPaying: a.paying, incomeKeptPercent: a.kept, trials: a.trials,
    byMonth: a.rows.map(({ month, ...r }) => ({ month, won: rupees(r.new + r.expansion + r.reactivation), lost: rupees(-r.contraction - r.churn), end: rupees(r.closing) })),
    plans: a.plans.map((p) => ({ plan: p.name, cafes: p.cafes, trials: p.trials, income: rupees(p.paise) })), cafeSales: a.salesLine.map((s) => ({ month: s.month, sales: rupees(s.paise) })),
  };
  const said = await ask(ASK, JSON.stringify(facts), { max: 300, temperature: 0.3, tenant: account && { aiApiKey: account.key, aiBaseUrl: account.base, aiModel: account.model } });
  if (!said) throw new AppError("The AI account didn't answer. Try again in a minute.", 502);
  return said.split("\n").map((line) => line.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, "").trim()).filter(Boolean).slice(0, 3);
}
