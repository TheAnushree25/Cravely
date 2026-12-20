// Plain rules for sales leads, used by the screens, the enquiry form and the server.
import { cleanEmail } from "@/modules/access/password";
import { AppError, text } from "@/modules/shared/errors";
import { shortDay, todayIst } from "@/modules/shared/time";

export const STAGES = {
  enquiry: { label: "New", tone: "brand" },
  contacted: { label: "Contacted", tone: "info" },
  demo: { label: "Demo", tone: "info" },
  qualified: { label: "Qualified", tone: "warn" },
  won: { label: "Won", tone: "good" },
  lost: { label: "Lost", tone: "calm" },
};
export const OPEN_STAGES = ["enquiry", "contacted", "demo", "qualified"];
export const stageLabel = (stage) => STAGES[stage]?.label || stage;

export const SOURCES = { referral: "Referral", "walk-in": "Walk-in", event: "Event", other: "Other" };
export const sourceLabel = (source) => (source === "website" ? "Website" : SOURCES[source] || "Added by hand");

// Shown under the enquiry form and kept with the lead, word for word.
export const CONSENT = "By sending this, you agree that Cravely may contact you about your enquiry by phone, WhatsApp or email.";

// A reminder is for a day in India: "overdue", "today", "later", or null without one.
export function dueState(lead, now = new Date()) {
  if (!lead.remindAt || !OPEN_STAGES.includes(lead.stage)) return null;
  const day = todayIst(lead.remindAt), today = todayIst(now);
  return day < today ? "overdue" : day === today ? "today" : "later";
}
export function dueText(lead, now = new Date()) {
  const due = dueState(lead, now);
  return !due ? "" : due === "today" ? "Today" : `${due === "overdue" ? "Overdue since " : ""}${shortDay(lead.remindAt)}`;
}

const wrong = (field, message) => new AppError(message, 400, { field });

// Someone's details from a form. A phone number or an email address has to be there, or
// nobody can answer.
export function readContact(body, { needsEmail = false } = {}) {
  const name = text(body.name, 80);
  if (!name) throw wrong("name", "Enter a name.");
  const typed = text(body.email, 200), email = typed ? cleanEmail(typed) : "";
  if (email === null || (needsEmail && !email)) throw wrong("email", "Enter a valid email address.");
  const phone = text(body.phone, 24);
  const digits = phone.replace(/\D/g, "").length;
  if (phone && (digits < 7 || digits > 15)) throw wrong("phone", "Check the phone number.");
  if (!phone && !email) throw wrong("phone", "Enter a phone number or an email address.");
  return { name, email, phone, cafe: text(body.cafe, 120), city: text(body.city, 60), message: text(body.message, 1000) };
}
