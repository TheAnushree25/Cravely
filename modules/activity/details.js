// What a log entry says beyond "who did what", in plain words instead of stored values.
import { ROLE_LABEL } from "@/modules/access/rules";
import { formatPaise } from "@/modules/shared/money";
import { stamp } from "@/modules/shared/time";

const WORDS = {
  ...ROLE_LABEL, cash: "Cash", upi: "UPI", card: "Card", online: "Online", active: "Active", on_leave: "On leave", disabled: "Can't sign in",
  open: "Open", paused: "Paused", closed: "Closed", out_of_service: "Out of use", due: "Still to be paid back", under_review: "Being checked", done: "Paid back",
};
const word = (v) => (Object.hasOwn(WORDS, v) ? WORDS[v] : String(v));
const spelled = (key) => key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();
const rupees = (v) => formatPaise(Math.round(Math.abs(v) * 100));
const count = (v) => (Number(v) === 0 ? "Matched the count" : `${rupees(v)} ${v > 0 ? "over" : "short"}`);
const some = (single, many) => (v) => `${v} ${v === 1 ? single : many}`;
const nothing = () => "";

const SAY = {
  reason: String, note: String, method: word, status: word, state: word, role: word,
  from: (v) => `was ${word(v)}`, to: (v) => `now ${word(v)}`,
  available: (v) => (v ? "Back on sale" : "Sold out"),
  again: () => "new link",
  outlets: (v) => v.join(", "), fields: (v) => v.map(spelled).join(", "), changed: (v) => v.map(spelled).join(", "),
  delta: (v) => `${v > 0 ? "+" : ""}${v} points`,
  amount: rupees, total: rupees, sales: rupees, percent: (v) => `${v}%`, bills: some("bill", "bills"), points: some("point", "points"),
  stars: some("star", "stars"), people: some("person", "people"), seats: some("seat", "seats"),
  name: (v) => `now ${v}`, approvedBy: (v) => `approved by ${v}`, reference: (v) => `reference ${v}`, until: (v) => `until ${stamp(v)}`,
  sold: (v) => (v ? "Sold here" : "Not sold here"), demo: () => "as a test, nobody got it",
  added: (v) => (v === true ? "added" : `${v} added`), created: (v) => `${v} added`, updated: (v) => `${v} changed`, skipped: (v) => `${v} skipped`,
  remaining: (v) => `${v} mins left`, difference: count, variance: count, openingFloat: (v) => `${rupees(v)} to start with`,
  active: nothing, label: nothing, saved: nothing, // the status or the name says it already
};

// A detail nobody has written words for is still shown, with its name spelled out.
function say(key, v) {
  if (v === null || v === undefined || v === "" || (Array.isArray(v) ? !v.length : typeof v === "object") || /Ids?$/.test(key)) return "";
  if (Object.hasOwn(SAY, key)) return Array.isArray(v) === ["outlets", "fields", "changed"].includes(key) ? SAY[key](v) : `${spelled(key)}: ${v}`;
  if (key.endsWith("Paise") && Number.isInteger(v)) return `${spelled(key.slice(0, -5))}: ${formatPaise(v)}`;
  return typeof v === "boolean" ? `${v ? "" : "not "}${spelled(key)}` : `${spelled(key)}: ${Array.isArray(v) ? v.join(", ") : v}`;
}

export function detailsOf(meta) {
  const said = Object.entries(meta).map(([key, v]) => say(key, v)).filter(Boolean).join(", ");
  return masked(said.charAt(0).toUpperCase() + said.slice(1)).slice(0, 240);
}

// Contact details stay recognisable to someone who knows them and useless to anyone else.
// Guests who only gave a number have it inside a made-up address, so that counts as a number.
const ending = (digits) => `number ending ${digits.slice(-4)}`;
export const masked = (value) => String(value ?? "")
  .replace(/[^\s@,;<>()]+@[^\s@,;<>()]+/g, (m) => {
    const [name, host] = m.split("@"), digits = name.replace(/\D/g, "");
    return digits.length >= 10 ? ending(digits) : `${[...name][0]}•••@${host}`;
  })
  .replace(/\+?\d[\d\s-]{8,}\d/g, (m) => { const digits = m.replace(/\D/g, ""); return digits.length >= 10 ? ending(digits) : m; });

// Some entries only know the internal number of what was changed, which tells a reader nothing.
export const targetOf = (target) => (/^c[a-z0-9]{24}$/.test(target) ? "" : masked(target));
