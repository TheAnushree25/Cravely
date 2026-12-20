// Announcements: which cafés can be chosen, what one may say and when it goes out. No
// database here, so the screen uses it as well.
import { AppError, text } from "@/modules/shared/errors";
import { parseMap } from "@/modules/shared/json";
import { isDateStr, istInstant, parseClock } from "@/modules/shared/time";
import { SUB_STATE } from "./billingRules";

// Short on purpose: in the café's console it is a line above the page, not a letter.
export const TITLE_MAX = 60, BODY_MAX = 240;
const CAFES_MAX = 200;

export const PEOPLE = { owners: "Owners only", team: "The whole team" };
// Groups by how they pay, in the words of the billing page.
export const GROUPS = { trialing: SUB_STATE.trialing.label, active: SUB_STATE.active.label, past_due: SUB_STATE.past_due.label };

export const STATE = {
  scheduled: { label: "Scheduled", tone: "info" },
  sent: { label: "Sent", tone: "good" },
  stopped: { label: "Taken down", tone: "calm" },
  cancelled: { label: "Cancelled", tone: "calm" },
};
export const stateOf = ({ sent, cancelledAt }) => (cancelledAt ? (sent ? "stopped" : "cancelled") : sent ? "sent" : "scheduled");

// Who cancelled it, when nobody did: at its time there was no one left to get it.
export const NOBODY = "nobody matched";

export const peopleText = (n) => `${n} ${n === 1 ? "person" : "people"}`;
export const reachText = ({ people, cafes }) => `${peopleText(people)} in ${cafes} café${cafes === 1 ? "" : "s"}`;
export const share = (n, of) => (of ? `${n} (${Math.round((n / of) * 100)}%)` : String(n));

// { who: "all" | "cafes" | "plan:…" | one of GROUPS, people, cafes? }. The chosen cafés come as "id,id".
export function readAudience({ who, people, cafes }) {
  if (!Object.hasOwn(PEOPLE, String(people))) throw new AppError("Choose who in the café gets it.");
  if (who === "cafes") {
    const ids = [...new Set(String(cafes || "").split(",").filter(Boolean))].sort();
    if (!ids.length) throw new AppError("Choose at least one café.");
    if (ids.length > CAFES_MAX) throw new AppError(`Choose at most ${CAFES_MAX} cafés, or a whole group.`);
    return { who, people, cafes: ids };
  }
  if (who !== "all" && !Object.hasOwn(GROUPS, String(who)) && !/^plan:[\w-]{1,40}$/.test(who)) throw new AppError("Choose which cafés get it.");
  return { who, people };
}

// The first announcements only kept a word like "all", and went to whole teams.
export function parseAudience(stored) {
  const kept = parseMap(stored);
  return kept.who ? kept : { who: stored, people: "team" };
}

export function audienceText({ who, people, cafes = [] }, planNames = {}) {
  const plan = who.replace(/^plan:/, "");
  const cafeText = who === "all" ? "All cafés" : who === "cafes" ? `${cafes.length} chosen café${cafes.length === 1 ? "" : "s"}` : GROUPS[who] || `${planNames[plan] || plan} plan`;
  return `${cafeText}, ${PEOPLE[people].toLowerCase()}`;
}

// null means now. A day and a clock time are India time.
export function readWhen({ when, date, time }) {
  if (when === "now") return null;
  const minutes = parseClock(time);
  if (when !== "later" || !isDateStr(date) || minutes === null) throw new AppError("Choose when it goes out: now, or a day and a time.");
  return istInstant(date, minutes);
}

// What was typed, as it is kept.
export function readAnnouncement(body) {
  const title = text(body.title, 1000), words = text(body.body, 5000);
  if (!title) throw new AppError("Give it a title.");
  if (!words) throw new AppError("Write what you want to say.");
  if (title.length > TITLE_MAX || words.length > BODY_MAX) throw new AppError(`Keep the title to ${TITLE_MAX} characters and the text to ${BODY_MAX}.`);
  return { title, body: words, audience: JSON.stringify(readAudience(body)), scheduledAt: readWhen(body) };
}
