// Café clocks. Every café runs on India time, whatever the server or the guest's
// phone is set to, so all calendar maths goes through these helpers.

export const IST_OFFSET_MIN = 330;
const MIN = 60_000;
const DAY_MIN = 24 * 60;

const pad = (n) => String(n).padStart(2, "0");

// The wall clock in India at an instant: { dateStr, minutes, dow } (dow 0 = Sunday).
export function istParts(at = new Date()) {
  const d = new Date(new Date(at).getTime() + IST_OFFSET_MIN * MIN);
  return {
    dateStr: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
    dow: d.getUTCDay(),
  };
}

export const todayIst = (now = new Date()) => istParts(now).dateStr;

export function isDateStr(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// The instant of a wall-clock minute on an India date. Minutes may run past 1440:
// 1500 on the 5th is 1 am on the 6th, which is how late closing times are written.
export function istInstant(dateStr, minutes = 0) {
  return new Date(Date.parse(`${dateStr}T00:00:00Z`) + (minutes - IST_OFFSET_MIN) * MIN);
}

export function dayRange(dateStr) {
  return { from: istInstant(dateStr, 0), to: istInstant(dateStr, DAY_MIN) };
}

export function addDays(dateStr, n) {
  return new Date(Date.parse(`${dateStr}T00:00:00Z`) + n * DAY_MIN * MIN).toISOString().slice(0, 10);
}

export const dowOf = (dateStr) => new Date(`${dateStr}T00:00:00Z`).getUTCDay();

export const addMinutes = (at, n) => new Date(new Date(at).getTime() + n * MIN);

// Whole minutes from a to b; negative when b is earlier.
export const minutesBetween = (a, b) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / MIN);

// "08:30" -> 510. Null for anything that isn't a real time.
export function parseClock(s) {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(s || "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

const fmt = (opts) => {
  const f = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", ...opts });
  return (at) => (at ? f.format(new Date(at)) : "");
};
const clockRaw = fmt({ hour: "numeric", minute: "2-digit", hour12: true });
export const clock = (at) => clockRaw(at).replace(/\s?([ap])\.?m\.?/i, (_, x) => ` ${x.toLowerCase()}m`);
export const shortDay = fmt({ weekday: "short", day: "numeric", month: "short" });
export const longDay = fmt({ weekday: "long", day: "numeric", month: "long" });
export const stamp = (at) => (at ? `${shortDay(at)}, ${clock(at)}` : "");

// "Today", "Tomorrow" or "Sat, 20 Dec".
export function friendlyDay(at, now = new Date()) {
  const d = istParts(at).dateStr, t = todayIst(now);
  if (d === t) return "Today";
  if (d === addDays(t, 1)) return "Tomorrow";
  return shortDay(at);
}

// "just now", "2 mins ago", "1 hr 5 mins ago", "yesterday", "5 days ago", "Sat, 20 Dec"
export function ago(at, now = new Date()) {
  const m = Math.max(0, minutesBetween(at, now));
  if (m < 1) return "just now";
  if (m < DAY_MIN) return `${spell(m)} ago`;
  if (m < 2 * DAY_MIN) return "yesterday";
  return m < 30 * DAY_MIN ? `${Math.floor(m / DAY_MIN)} days ago` : shortDay(at);
}

// 75 -> "1 hr 15 mins"
export function spell(mins) {
  const m = Math.max(0, Math.round(mins));
  if (m < 60) return `${m} min${m === 1 ? "" : "s"}`;
  const h = Math.floor(m / 60), r = m % 60;
  return `${h} hr${h === 1 ? "" : "s"}${r ? ` ${r} min${r === 1 ? "" : "s"}` : ""}`;
}
