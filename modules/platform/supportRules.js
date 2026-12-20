// Support conversations: their words, how soon an answer is due, and which changes make
// sense. No database here, so the screens of both consoles use it as well.
import { minutesBetween, shortDay, spell } from "@/modules/shared/time";

const HOUR = 3_600_000;
export const TEXT_MAX = 4000;

// `ask` is how a café is asked about it, `label` is what our own team reads.
export const PRIORITIES = {
  urgent: { label: "Urgent", hours: 4, ask: "Guests can't order or pay" },
  high: { label: "High", hours: 8, ask: "Something is broken, but we can work" },
  medium: { label: "Medium", hours: 24, ask: "It can wait a day" },
  low: { label: "Low", hours: 72, ask: "A question or an idea" },
};

// The short word goes in front of the subject: "Plan: where is my invoice".
export const TOPICS = {
  orders: { label: "Orders and tables", short: "Orders" },
  till: { label: "Till and payments", short: "Till" },
  menu: { label: "Menu", short: "Menu" },
  plan: { label: "Plan and invoices", short: "Plan" },
  account: { label: "Sign-in and team", short: "Sign-in" },
  other: { label: "Something else", short: "" },
};

export const STATES = { open: "Open", awaiting_cafe: "Waiting for the café", closed: "Closed" };
export const CAFE_STATES = { open: { label: "With us", tone: "info" }, awaiting_cafe: { label: "Your turn", tone: "warn" }, closed: { label: "Closed", tone: "calm" } };

// What each state can be changed to by hand. A reply moves it by itself.
export const MOVES = { open: ["awaiting_cafe", "closed"], awaiting_cafe: ["open", "closed"], closed: ["open"] };

export const dueFrom = (start, priority) => new Date(new Date(start).getTime() + PRIORITIES[priority].hours * HOUR);

// What a change does to the state, the due time and the closing time. The time to answer
// runs from when it became our turn: a new priority moves the end and not the start, and it
// starts again when the café answers or the conversation is opened again.
export function changed(ticket, { status = ticket.status, priority = ticket.priority }, now = new Date()) {
  const ourTurnAgain = status === "open" && ticket.status !== "open";
  const start = ourTurnAgain ? now : new Date(ticket.dueAt).getTime() - PRIORITIES[ticket.priority].hours * HOUR;
  return { status, priority, dueAt: dueFrom(start, priority), closedAt: status === "closed" ? ticket.closedAt || now : null };
}

// Only what waits for us can be late. At risk = late already, or due this soon.
export const RISK_MS = 2 * HOUR;

const rough = (mins) => {
  if (mins < 60) return spell(mins);
  if (mins < 1440) return spell(Math.round(mins / 60) * 60);
  const days = Math.round(mins / 1440);
  return `${days} day${days === 1 ? "" : "s"}`;
};

export function dueText(ticket, now = new Date()) {
  if (ticket.status === "closed") return { text: ticket.closedAt ? `Closed ${shortDay(ticket.closedAt)}` : "Closed", tone: "calm" };
  if (ticket.status === "awaiting_cafe") return { text: STATES.awaiting_cafe, tone: "info" };
  const left = minutesBetween(now, ticket.dueAt);
  if (left <= 0) return { text: left === 0 ? "Due now" : `Late by ${rough(-left)}`, tone: "bad" };
  return { text: `Due in ${rough(left)}`, tone: left * 60_000 <= RISK_MS ? "warn" : "calm" };
}
