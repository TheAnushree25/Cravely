// Which days a report covers, what it is compared with and how the result is worded.
// No database here, so the screens and the server use the same rules.
import { AppError } from "@/modules/shared/errors";
import { formatPaise } from "@/modules/shared/money";
import { addDays, dayRange, isDateStr, istInstant, todayIst } from "@/modules/shared/time";

export const RANGES = [["today", "Today"], ["yesterday", "Yesterday"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["own", "Choose dates"]];
export const MAX_DAYS = 366;
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const HOUR = 3600, DAY = 24 * HOUR;
const short = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
export const dayLabel = (dateStr) => short.format(istInstant(dateStr, 720));
const named = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long" });
export const weekday = (dateStr) => named.format(istInstant(dateStr, 720));
export const hourLabel = (h) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

// `before` is the equally long stretch right before. While the last day is still running it
// stops at the same minute too, so a morning is never compared with a whole day.
export function periodOf({ range, first, last } = {}, now = new Date()) {
  const today = todayIst(now);
  if (range === "own") {
    if (!isDateStr(first) || !isDateStr(last)) throw new AppError("Choose the first and the last day.");
    if (first > last) throw new AppError("The first day has to come before the last one.");
    if (last > today) throw new AppError("The last day can't be in the future.");
  } else {
    last = range === "yesterday" ? addDays(today, -1) : today;
    first = addDays(last, range === "today" || range === "yesterday" ? 0 : 1 - Number(["7", "90"].includes(range) ? range : 30));
  }
  const { from } = dayRange(first), end = dayRange(last).to;
  const days = Math.round((end - from) / (DAY * 1000));
  if (days > MAX_DAYS) throw new AppError(`Choose at most ${MAX_DAYS} days.`);
  const to = new Date(Math.min(end, now)), back = days * DAY * 1000;
  return { first, last, days, from, to, running: to < end, before: { from: new Date(from - back), to: new Date(to - back) } };
}

// The steps of a chart over a period: hours of one day, days up to three months, then weeks
// counted from the first day, so two periods of the same length line up.
export function stepsOf({ first, days }) {
  const unit = days === 1 ? "hour" : days <= 92 ? "day" : "week";
  const seconds = { hour: HOUR, day: DAY, week: 7 * DAY }[unit];
  const labels = Array.from({ length: Math.ceil((days * DAY) / seconds) }, (_, i) => (unit === "hour" ? hourLabel(i) : dayLabel(addDays(first, unit === "day" ? i : i * 7))));
  return { unit, seconds, labels };
}

// One value per step: null where nothing can be known (before the first sale ever, or still
// to come), 0 where the café simply sold nothing.
export function fillSteps({ from, to }, { seconds, labels }, found, firstSale) {
  return labels.map((_, i) => {
    const start = from.getTime() + i * seconds * 1000;
    if (!firstSale || start >= to || start + seconds * 1000 <= firstSale) return null;
    return found.get(i) ?? 0;
  });
}

// How much more or less than before, in whole percent. Null when there is nothing to
// compare with: that is not the same as "no change".
export const change = (now, before) => (before > 0 && now !== null ? Math.round(((now - before) / before) * 100) : null);
export const percentOf = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : null);

const signed = (n) => `${n > 0 ? "+" : ""}${n}`;
export const changeText = (percent, than = "the days before") => (percent === null ? "No earlier data" : percent === 0 ? `Same as ${than}` : `${signed(percent)}% on ${than}`);
export const pointsText = (now, before, than = "the days before") => (now === null || before === null ? "No earlier data" : now === before ? `Same as ${than}` : `${signed(now - before)} points on ${than}`);

// Averages are shown in whole rupees; totals to the paisa.
export const averageText = (paise) => (paise === null ? "–" : formatPaise(Math.round(paise / 100) * 100));

// The line under a day's sales: "12% more than last Saturday by this time".
export function dayText(sales, before, than) {
  if (!before.salesPaise) return `Nothing was sold ${than}`;
  if (!sales.orders) return `${formatPaise(before.salesPaise)} was sold ${than}`;
  const percent = change(sales.salesPaise, before.salesPaise);
  return percent === 0 ? `The same as ${than}` : `${Math.abs(percent)}% ${percent > 0 ? "more" : "less"} than ${than}`;
}

export const CHANNELS = [["table", "Table QR"], ["pickup", "Pickup"], ["till", "Till"]];
export const METHODS = [["online", "Online"], ["upi", "UPI at the counter"], ["card", "Card"], ["cash", "Cash"], ["other", "Not recorded"]];
