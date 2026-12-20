// An expected refusal ("that table was just taken"). Its message is written for the
// person using the app; anything else that is thrown stays a plain 500.
export class AppError extends Error {
  constructor(message, status = 400, extra = null) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.extra = extra;
  }
}

export const notFound = (what = "That") => new AppError(`${what} was not found.`, 404);

// Text typed by a person: control characters out, trimmed, capped.
export function text(value, max = 200) {
  // eslint-disable-next-line no-control-regex
  return String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
}

// Whole number inside a range, or the fallback.
export function wholeNumber(value, { min = 0, max = 1_000_000, fallback = null } = {}) {
  const n = typeof value === "string" && value.trim() === "" ? NaN : Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}
