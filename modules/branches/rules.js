// Opening hours, ordering status and the checks on an outlet's own details.
import { AppError, text } from "@/modules/shared/errors";
import { parseList } from "@/modules/shared/json";
import { addDays, clock, dowOf, friendlyDay, istInstant, parseClock, todayIst } from "@/modules/shared/time";

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const DEFAULT_HOURS = DAY_NAMES.map(() => ({ open: "08:00", close: "23:00", closed: false }));
export const BRANCH_STATUSES = ["open", "paused", "closed"];
// Orders somebody still has to make, hand over or be paid for.
export const LIVE_ORDERS = ["placed", "preparing", "ready"];

// Stored hours -> 7 rows of minutes, Sunday first. A closing time at or before opening
// means "after midnight", so 18:00–01:00 becomes 1080–1500. Null = closed that day.
export function parseHours(stored) {
  const rows = parseList(stored);
  const source = rows.length === 7 ? rows : DEFAULT_HOURS;
  return source.map((r) => {
    const open = parseClock(r?.open), close = parseClock(r?.close);
    if (r?.closed || open === null || close === null) return null;
    return { open, close: close <= open ? close + 1440 : close };
  });
}

// When the outlet is open on one India date, as two instants, or null.
export function openWindow(stored, dateStr) {
  const row = parseHours(stored)[dowOf(dateStr)];
  return row ? { from: istInstant(dateStr, row.open), to: istInstant(dateStr, row.close) } : null;
}

// The opening window that contains `now`. Yesterday's counts too: at 00:30 a café that
// closes at 1 am is still open on last night's hours.
export function currentWindow(stored, now = new Date()) {
  const today = todayIst(now);
  for (const d of [addDays(today, -1), today]) {
    const w = openWindow(stored, d);
    if (w && now >= w.from && now < w.to) return { ...w, dateStr: d };
  }
  return null;
}

export function nextOpening(stored, now = new Date()) {
  const today = todayIst(now);
  for (let i = 0; i < 8; i++) {
    const w = openWindow(stored, addDays(today, i));
    if (w && w.from > now) return w.from;
  }
  return null;
}

// A pause with an end is over by itself, without anybody switching it off.
const isPaused = (branch, now) => branch.status === "paused" && (!branch.pausedUntil || new Date(branch.pausedUntil) > now);

// Can guests order at this outlet right now, and if not, what do we tell them?
export function branchState(branch, now = new Date()) {
  const paused = isPaused(branch, now);
  const win = currentWindow(branch.hours, now);
  const opens = win ? null : nextOpening(branch.hours, now);
  const base = { openNow: !!win, closesAt: win?.to || null, opensAt: opens };
  if (branch.status === "closed") return { ...base, accepting: false, reason: "This outlet is closed for now." };
  if (paused) {
    return { ...base, accepting: false, reason: branch.pausedUntil
      ? `Orders are paused for a short while. Back at ${clock(branch.pausedUntil)}.`
      : "Orders are paused for a short while." };
  }
  if (branch.enforceHours && !win) {
    return { ...base, accepting: false, reason: opens ? `We're closed right now. Open again ${clock(opens)}.` : "We're closed right now." };
  }
  return { ...base, accepting: true, reason: null };
}

// "at 8:00 am", "tomorrow at 8:00 am" or "on Sat, 20 Dec at 8:00 am"
function when(at, now) {
  const day = friendlyDay(at, now);
  return `${day === "Today" ? "" : day === "Tomorrow" ? "tomorrow " : `on ${day} `}at ${clock(at)}`;
}

// The same for the team: a word, its colour, and one line about what happens next.
export function outletStatus(branch, now = new Date()) {
  const { state } = branch;
  if (branch.archived) return { label: "Archived", tone: "calm", line: "It takes no orders. Its past orders and bills are kept." };
  if (branch.status === "closed") return { label: "Closed", tone: "bad", line: "Guests can't order here until you open it." };
  if (isPaused(branch, now)) return { label: "Paused", tone: "warn", line: branch.pausedUntil ? `Takes orders again ${when(branch.pausedUntil, now)}.` : "Guests can't order here until you open it." };
  if (!state.accepting) return { label: "Outside hours", tone: "info", line: state.opensAt ? `Takes orders again ${when(state.opensAt, now)}.` : "It has no opening hours this week." };
  return { label: "Open", tone: "good", line: state.openNow ? `Taking orders. Closes at ${clock(state.closesAt)}.` : "Taking orders, also outside the opening hours." };
}

const PAUSE_DAYS = 7;

// When a pause should end: still to come, and at most a week away. Empty = until someone opens it.
export function checkPause(until, now = new Date()) {
  if (until === null || until === undefined || until === "") return { ok: true, value: null };
  const at = new Date(until);
  if (Number.isNaN(at.getTime())) return { ok: false, error: "Choose when to take orders again." };
  if (at <= now) return { ok: false, error: "Choose a time that is still to come." };
  if (at - now > PAUSE_DAYS * 86_400_000) return { ok: false, error: `A pause can last up to ${PAUSE_DAYS} days. For longer, close the outlet.` };
  return { ok: true, value: at };
}

// Why an outlet can't be archived yet, or null.
export function archiveProblem({ orders, shifts, others }) {
  const count = `${orders} open order${orders === 1 ? "" : "s"}`;
  if (orders && shifts) return `This outlet has ${count} and an open till shift. Finish or cancel the orders and close the shift first.`;
  if (orders) return `This outlet has ${count}. Finish or cancel ${orders === 1 ? "it" : "them"} first.`;
  if (shifts) return "This outlet has an open till shift. Close it first.";
  return others ? null : "This is your only outlet, so it can't be archived. Add another one first, or close it.";
}

// What is wrong with the seven rows of the form, or null.
export function hoursProblem(rows) {
  if (!Array.isArray(rows) || rows.length !== 7) return "Enter the hours for all seven days.";
  for (const [i, r] of rows.entries()) {
    if (r?.closed) continue;
    const open = parseClock(r?.open), close = parseClock(r?.close), next = rows[(i + 1) % 7];
    const nextOpen = next?.closed ? null : parseClock(next?.open);
    if (open === null || close === null) return `Enter when ${DAY_NAMES[i]} opens and closes.`;
    if (open === close) return `${DAY_NAMES[i]} opens and closes at the same time.`;
    if (close < open && nextOpen !== null && nextOpen < close) return `${DAY_NAMES[i]} closes after ${DAY_NAMES[(i + 1) % 7]} has opened.`;
  }
  return null;
}

// The rows as they are stored, or null when something isn't right. A closed day keeps its
// times, so switching it back on doesn't mean typing them again.
export function cleanHours(rows) {
  if (hoursProblem(rows)) return null;
  const time = (value, other) => (parseClock(value) === null ? other : String(value).trim().padStart(5, "0"));
  return rows.map((r) => ({ open: time(r.open, "08:00"), close: time(r.close, "23:00"), closed: !!r.closed }));
}

// "Indiranagar" -> "IND", kept different from the codes already in use.
export function suggestCode(name, taken = []) {
  const letters = String(name).normalize("NFKD").replace(/[^A-Za-z0-9]/g, "").toUpperCase() || "CAFE";
  const used = new Set(taken);
  for (let len = 3; len <= Math.min(6, letters.length); len++) if (!used.has(letters.slice(0, len))) return letters.slice(0, len);
  for (let n = 2; ; n++) { const code = letters.slice(0, 3) + n; if (!used.has(code)) return code; }
}

// Kept as it was typed ("080 4123 4567"), as long as it can be a phone number.
export function checkPhone(value) {
  const s = text(value, 40), digits = s.replace(/\D/g, "").length;
  if (!s || (/^\+?[\d\s()-]+$/.test(s) && digits >= 8 && digits <= 15)) return { ok: true, value: s };
  return { ok: false, error: "That doesn't look like a phone number. Use digits, like 080 4123 4567." };
}

// The licence number every food business in India shows to its guests.
export function checkFssai(value) {
  const s = text(value, 40).replace(/[\s-]/g, "");
  return !s || /^\d{14}$/.test(s) ? { ok: true, value: s } : { ok: false, error: "An FSSAI licence number has 14 digits." };
}

// The answer to a save from a page that was read before somebody else's change.
export const stale = () => new AppError("Somebody else changed this in the meantime. Load the latest, then make your change again.", 409, { code: "STALE" });

/* ---------------------------------- GSTIN ---------------------------------- */
const GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// A GSTIN carries its own check digit, so a mistyped one can be caught before it is
// printed on every bill. Empty is fine: not every outlet is registered.
export function checkGstin(value) {
  const s = String(value || "").trim().toUpperCase();
  if (!s) return { ok: true, value: "" };
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(s)) return { ok: false, error: "A GSTIN has 15 characters, like 29ABCDE1234F1Z5." };
  const state = Number(s.slice(0, 2));
  if (state < 1 || state > 38) return { ok: false, error: "The first two digits aren't a valid state code." };
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = GST_CHARS.indexOf(s[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  if (GST_CHARS[(36 - (sum % 36)) % 36] !== s[14]) return { ok: false, error: "That GSTIN doesn't add up. Please check it against your certificate." };
  return { ok: true, value: s };
}
