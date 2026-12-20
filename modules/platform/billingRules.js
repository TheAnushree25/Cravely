// What Cravely charges its cafés: the words, the dates and the arithmetic. No database in
// here, so the screens use the same rules as the server.
//
// Every price is a whole number of rupees a month, also for cafés that pay once a year. GST
// is rounded to the rupee, as the law allows, so the paise columns are always rupees * 100.
import { AppError, text, wholeNumber } from "@/modules/shared/errors";
import { parseList } from "@/modules/shared/json";
import { addDays, dayRange, todayIst } from "@/modules/shared/time";

export const CYCLES = { monthly: { label: "Monthly", months: 1 }, annual: { label: "Yearly", months: 12 } };
export const isCycle = (value) => Object.hasOwn(CYCLES, String(value));

export const SUB_STATE = {
  trialing: { label: "On trial", tone: "info" },
  trial_over: { label: "Trial over", tone: "warn" },
  active: { label: "Active", tone: "good" },
  past_due: { label: "Payment late", tone: "bad" },
  cancelled: { label: "Cancelled", tone: "calm" },
};
export const INVOICE_STATE = {
  open: { label: "Open", tone: "warn" },
  overdue: { label: "Overdue", tone: "bad" },
  paid: { label: "Paid", tone: "good" },
  void: { label: "Void", tone: "calm" },
};
export const METHODS = { upi: "UPI", bank: "Bank transfer", card: "Card", cash: "Cash", cheque: "Cheque" };
export const methodLabel = (method) => METHODS[method] || "Other";

// A limit in words. Limits are shown and compared, nothing is refused because of them.
export const outletsText = (n) => (n === null ? "Any number of outlets" : `${n} outlet${n === 1 ? "" : "s"}`);
export const peopleText = (n) => (n === null ? "Any number of people" : `${n} ${n === 1 ? "person" : "people"}`);
export const overLimit = ({ used, limit }) => limit !== null && used > limit;

/* ------------------------------- Prices ------------------------------- */
export const addOnsOf = (row) => parseList(row?.addOns).filter((a) => a?.key && Number.isInteger(a.price));

// The list price a month. The yearly price is kept as twelve equal months.
export const listPrice = (plan, cycle) => (cycle === "annual" && plan.annualPrice ? Math.round(plan.annualPrice / 12) : plan.price);

// What was agreed with a café, add-ons included, a month and per bill.
export const monthlyTotal = (sub) => sub.price + addOnsOf(sub).reduce((sum, a) => sum + a.price, 0);
export const billTotal = (sub) => monthlyTotal(sub) * CYCLES[sub.cycle].months;

// Recurring revenue a month. A trial pays nothing yet and a cancelled café nothing any more.
export const revenueOf = (sub) => (["active", "past_due"].includes(sub.status) ? monthlyTotal(sub) : 0);

// What a change of recurring revenue is called, or null when nothing moved.
export function moveKind(before, after, paidBefore = false) {
  if (before === after) return null;
  if (before === 0) return paidBefore ? "reactivation" : "new";
  if (after === 0) return "churn";
  return after > before ? "expansion" : "contraction";
}

// What a subscription is called today. A trial runs out and an invoice becomes late without
// anybody pressing a button, so the stored status alone can be a day behind.
export function subState(sub, overdue, now = new Date()) {
  if (sub.status === "cancelled") return "cancelled";
  if (sub.status === "trialing") return sub.trialEndsAt && new Date(sub.trialEndsAt) < now ? "trial_over" : "trialing";
  return overdue ? "past_due" : "active";
}

/* -------------------------------- Dates -------------------------------- */
const withYear = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
// "20 Dec 2026"
export const fullDay = (at) => (at ? withYear.format(new Date(at)) : "");

// What happens next with a subscription, in a few words.
export function nextStep(s) {
  if (s.state === "cancelled") return `Ended on ${fullDay(s.cancelledAt)}`;
  if (s.state === "trial_over") return `The trial ended on ${fullDay(s.trialEndsAt)}`;
  if (s.state === "trialing") return s.trialEndsAt ? `Free until ${fullDay(s.trialEndsAt)}` : "Free for now";
  return s.renews ? `Renews on ${fullDay(s.renews)}` : "";
}

// The same day some months on, or the last day of a shorter month: 31 Jan -> 28 Feb.
export function addMonths(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

// The last moment of an India day: something due on the 27th is late from the 28th.
export const endOfDay = (dateStr) => new Date(dayRange(dateStr).to.getTime() - 1);

// The next renewal day, today included.
export function nextRenewal(sub, now = new Date()) {
  if (!sub?.renewsAt || !["active", "past_due"].includes(sub.status)) return null;
  const today = todayIst(now), first = todayIst(sub.renewsAt);
  let day = first;
  for (let i = 1; day < today; i++) day = addMonths(first, i * CYCLES[sub.cycle].months);
  return day;
}

// The days the next bill covers: a whole month or year, right after the last one.
export function nextPeriod({ cycle, since, billedTo = null }) {
  const start = todayIst(since), after = billedTo && addDays(todayIst(billedTo), 1);
  const from = after && after > start ? after : start;
  return { from, to: addDays(addMonths(from, CYCLES[cycle].months), -1) };
}

/* ------------------------------- Invoices ------------------------------ */
export function invoiceLines(planName, sub) {
  const months = CYCLES[sub.cycle].months, span = months === 1 ? "1 month" : `${months} months`;
  return [{ label: `${planName} plan, ${span}`, amount: sub.price * months }, ...addOnsOf(sub).map((a) => ({ label: `${a.name}, ${span}`, amount: a.price * months }))];
}

export function invoiceAmounts(lines, taxPct) {
  const amount = lines.reduce((sum, l) => sum + l.amount, 0);
  const tax = Math.round((amount * Math.round((Number(taxPct) || 0) * 100)) / 10_000);
  return { amount, tax, total: amount + tax };
}

export const invoiceState = (invoice, now = new Date()) => (invoice.status === "open" && new Date(invoice.dueAt) < now ? "overdue" : invoice.status);
export const openAmount = (invoice) => (invoice.status === "open" ? Math.max(0, invoice.total - invoice.paid) : 0);

/* ------------------------------ Editing a plan ------------------------------ */
const rupees = (value, what) => {
  const n = wholeNumber(value, { max: 1_000_000 });
  if (n === null) throw new AppError(`${what} has to be in whole rupees.`);
  return n;
};
const orNoLimit = (value, what) => {
  if (value === null || value === undefined || value === "") return null;
  const n = wholeNumber(value, { min: 1, max: 100_000 });
  if (n === null) throw new AppError(`${what} is a number from 1. Leave it empty for no limit.`);
  return n;
};

// An add-on keeps its key when it gets another name or price, because the cafés that have it
// are found by that key.
function readAddOns(list, had) {
  const taken = new Set(had.map((a) => a.key));
  const addOns = (Array.isArray(list) ? list : []).slice(0, 20).map((a) => {
    const name = text(a?.name, 60);
    if (!name) throw new AppError("Give every add-on a name.");
    let key = had.some((h) => h.key === a.key) ? a.key : "";
    if (!key) {
      const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "add-on";
      key = base;
      for (let n = 2; taken.has(key); n++) key = `${base}-${n}`;
      taken.add(key);
    }
    return { key, name, price: rupees(a.price, `The price of ${name}`) };
  });
  if (new Set(addOns.map((a) => a.name.toLowerCase())).size < addOns.length) throw new AppError("Two add-ons have the same name.");
  return addOns;
}

// What was typed into the plan form, as it is kept. `had` = the add-ons the plan has now.
export function readPlanForm(body, had) {
  const yearly = body.yearly === "" || body.yearly === null || body.yearly === undefined ? null : rupees(body.yearly, "The yearly price");
  return {
    price: rupees(body.price, "The price"), annualPrice: yearly === null ? null : yearly * 12,
    maxBranches: orNoLimit(body.maxBranches, "The number of outlets"), maxStaff: orNoLimit(body.maxStaff, "The number of people"),
    addOns: JSON.stringify(readAddOns(body.addOns, had)), active: body.active !== false,
  };
}
