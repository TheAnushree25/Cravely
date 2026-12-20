// The platform's first page: what comes in, and what needs somebody. Each part belongs to an
// area, and nothing is looked up that the person may not open.
import { prisma } from "@/lib/db";
import { platformCan } from "@/modules/access/rules";
import { change, changeText } from "@/modules/reporting/periods";
import { formatPaise } from "@/modules/shared/money";
import { addDays, ago, dayRange, todayIst } from "@/modules/shared/time";
import { owedToUs } from "../billing";
import { stateOf } from "../cafeRules";
import { healthLine } from "../health";
import { OPEN_STAGES } from "../leadRules";
import { dueText, RISK_MS } from "../supportRules";
import { monthEnds, monthOf, monthsEnding, mrrAt, payingAt } from "./mrr";
import { salesByMonth, totalOf, utc } from "./rollup";
import { books } from "./service";

const DAY = 86_400_000;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// "Blue Cup, Corner Cafe and 3 more"
const some = (names) => {
  const all = [...new Set(names)];
  return all.length < 3 ? all.join(" and ") : `${all.slice(0, 2).join(", ")} and ${all.length - 2} more`;
};

/* ------------------------------- What comes in ------------------------------- */

async function income(now) {
  const { ledger } = await books();
  const paise = mrrAt(ledger, now), cafes = payingAt(ledger, now).size, before = mrrAt(ledger, new Date(now - 30 * DAY)), more = paise - before;
  const from = `From ${count(cafes, "café")}`;
  return {
    paise, line: monthEnds(ledger, monthsEnding(monthOf(now), 12)),
    says: !cafes ? "No café pays yet." : !before ? `${from}.` : !more ? `${from}, the same as a month ago.`
      : `${from}. That's ${formatPaise(Math.abs(more))} ${more > 0 ? "more" : "less"} than a month ago.`,
  };
}

async function owed(now) {
  const { owed: open, overdue, cafes } = await owedToUs(now);
  return { label: "To collect", value: formatPaise(open * 100), note: overdue ? `${formatPaise(overdue * 100)} of it is overdue` : open ? `From ${count(cafes, "café")}` : "Nothing is open", href: "/super/billing" };
}

async function cafes() {
  const rows = await prisma.tenant.groupBy({ by: ["status"], _count: { _all: true } });
  const number = (state) => rows.reduce((sum, r) => (stateOf(r.status) === state ? sum + r._count._all : sum), 0), waiting = number("onboarding");
  return { label: "Open cafés", value: number("active"), note: waiting ? `${waiting} being set up` : "None being set up", href: "/super/cafes?state=active" };
}

// Today is still running, so only the days before it are compared, with the same weekdays.
async function week(now) {
  const today = todayIst(now), total = async (from, to) => totalOf(await salesByMonth(addDays(today, from), addDays(today, to), { now }))?.paise ?? 0;
  const [all, over, before] = await Promise.all([total(-6, 0), total(-6, -1), total(-13, -8)]);
  return { label: "Café sales, last 7 days", value: formatPaise(all), note: changeText(change(over, before), "the week before"), href: "/super/analytics" };
}

async function conversations() {
  return { label: "Open conversations", value: await prisma.ticket.count({ where: { status: "open" } }), note: "Waiting for our answer", href: "/super/support" };
}

/* ------------------------------- What needs somebody ------------------------------- */
// Each gives one line with a link, or nothing. A single case goes straight to its own page.

async function lateAnswers(now) {
  const due = await prisma.ticket.findMany({
    where: { status: "open", dueAt: { lte: new Date(now.getTime() + RISK_MS) } }, orderBy: { dueAt: "asc" },
    select: { id: true, subject: true, status: true, dueAt: true, tenant: { select: { name: true } } },
  });
  if (due.length > 1) return { title: `${due.length} conversations need an answer soon`, note: some(due.map((t) => t.tenant.name)), href: "/super/support?tab=risk" };
  return due[0] && { title: `${due[0].tenant.name} is waiting for an answer`, note: `${due[0].subject}. ${dueText(due[0], now).text}.`, href: `/super/support/${due[0].id}` };
}

async function lateInvoices(now) {
  const late = await prisma.platformInvoice.findMany({
    where: { status: "open", dueAt: { lt: now } }, orderBy: { dueAt: "asc" }, select: { id: true, no: true, total: true, paid: true, dueAt: true, tenant: { select: { name: true } } },
  });
  const amount = formatPaise(late.reduce((sum, i) => sum + i.total - i.paid, 0) * 100);
  if (late.length > 1) return { title: `${amount} is overdue`, note: some(late.map((i) => i.tenant.name)), href: "/super/billing?state=overdue" };
  return late[0] && { title: `${late[0].tenant.name} owes ${amount}`, note: `${late[0].no}, due ${ago(late[0].dueAt, now)}`, href: `/super/billing/invoices/${late[0].id}` };
}

async function reminders(now) {
  const due = await prisma.lead.findMany({
    where: { stage: { in: OPEN_STAGES }, remindAt: { lt: dayRange(todayIst(now)).to } }, orderBy: { remindAt: "asc" }, select: { id: true, cafe: true, name: true, nextStep: true },
  });
  if (due.length > 1) return { title: `${due.length} leads to follow up`, note: some(due.map((l) => l.cafe || l.name)), href: "/super/leads" };
  return due[0] && { title: `Follow up with ${due[0].cafe || due[0].name}`, note: due[0].nextStep, href: `/super/leads?lead=${due[0].id}` };
}

// Open cafés that took no order for a week. The app may be fine, so it stands apart from health.
async function quiet(now) {
  const since = new Date(now - 7 * DAY);
  const rows = await prisma.$queryRaw`
    select t."id", t."name" from "Tenant" t where t."status" = 'active' and coalesce(t."onboardedAt", t."createdAt") < ${utc(since)}
      and not exists (select 1 from "Order" o where o."tenantId" = t."id" and o."status" <> 'cancelled' and o."createdAt" >= ${utc(since)}) order by t."name"`;
  if (rows.length > 1) return { title: `${rows.length} cafés had no order for 7 days`, note: some(rows.map((t) => t.name)), href: "/super/cafes?state=active&sort=quiet" };
  return rows[0] && { title: `${rows[0].name} had no order for 7 days`, note: "Ask if they need help.", href: `/super/cafes/${rows[0].id}` };
}

export async function overview(person, now = new Date()) {
  const mine = (parts) => parts.filter(([area]) => platformCan(person.role, area)).map(([, part]) => part);
  const all = (parts) => Promise.all(parts.map((part) => part(now)));
  const [[comesIn = null], figures, todo] = await Promise.all([
    all(mine([["analytics", income]])),
    all(mine([["billing", owed], ["cafes", cafes], ["analytics", week], ["support", conversations]]).slice(0, 3)),
    all(mine([["support", lateAnswers], ["health", healthLine], ["billing", lateInvoices], ["leads", reminders], ["cafes", quiet]])),
  ]);
  return { income: comesIn, figures, todo: todo.filter(Boolean) };
}
