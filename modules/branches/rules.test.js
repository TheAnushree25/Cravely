import { describe, expect, it } from "vitest";
import { cleanPrint, printPrefs } from "./print";
import { archiveProblem, branchState, checkFssai, checkGstin, checkPause, checkPhone, cleanHours, currentWindow, hoursProblem, openWindow, outletStatus, suggestCode } from "./rules";
import { istInstant } from "@/modules/shared/time";

const week = (open, close, over = {}) => JSON.stringify(Array.from({ length: 7 }, (_, i) => ({ open, close, closed: false, ...(over[i] || {}) })));
// 17 Dec 2026 is a Thursday.
const at = (h, m = 0, d = "2026-12-17") => istInstant(d, h * 60 + m);

describe("opening hours", () => {
  it("gives the window of a normal day", () => {
    const w = openWindow(week("08:00", "22:00"), "2026-12-17");
    expect([w.from, w.to]).toEqual([at(8), at(22)]);
  });
  it("is null on a closed day", () => expect(openWindow(week("08:00", "22:00", { 4: { closed: true } }), "2026-12-17")).toBe(null));
  it("stays open after midnight on last night's hours", () => {
    const hours = week("18:00", "01:00");
    expect(currentWindow(hours, at(0, 30, "2026-12-18"))?.dateStr).toBe("2026-12-17");
    expect(currentWindow(hours, at(1, 0, "2026-12-18"))).toBe(null);
  });
  it("refuses hours that aren't times", () => {
    expect(cleanHours([{ open: "8", close: "22:00" }])).toBe(null);
    expect(cleanHours(Array(7).fill({ open: "09:00", close: "09:00" }))).toBe(null);
    expect(cleanHours(Array(7).fill({ open: "09:00", close: "21:00" }))).toHaveLength(7);
  });
  it("says which day is wrong", () => {
    const rows = (over) => JSON.parse(week("08:00", "22:00", over));
    expect(hoursProblem(rows())).toBe(null);
    expect(hoursProblem(rows({ 1: { open: "" } }))).toBe("Enter when Monday opens and closes.");
    expect(hoursProblem(rows({ 1: { open: "25:00" } }))).toBe("Enter when Monday opens and closes.");
    expect(hoursProblem(rows({ 3: { close: "08:00" } }))).toBe("Wednesday opens and closes at the same time.");
    expect(hoursProblem("every day")).toMatch(/all seven days/);
  });
  it("refuses a night that runs into the next opening, also from Saturday to Sunday", () => {
    const rows = (over) => JSON.parse(week("08:00", "22:00", over));
    expect(hoursProblem(rows({ 5: { open: "18:00", close: "09:00" } }))).toBe("Friday closes after Saturday has opened.");
    expect(hoursProblem(rows({ 6: { open: "18:00", close: "09:00" } }))).toBe("Saturday closes after Sunday has opened.");
    expect(hoursProblem(rows({ 5: { open: "18:00", close: "09:00" }, 6: { closed: true } }))).toBe(null);
    expect(hoursProblem(rows({ 5: { open: "18:00", close: "02:00" } }))).toBe(null);
  });
  it("keeps the times of a closed day and throws away what isn't a time", () => {
    const rows = JSON.parse(week("09:00", "21:00", { 0: { closed: true }, 1: { closed: true, open: "<b>", close: null, extra: 1 } }));
    expect(cleanHours(rows).slice(0, 2)).toEqual([{ open: "09:00", close: "21:00", closed: true }, { open: "08:00", close: "23:00", closed: true }]);
  });
});

describe("taking orders", () => {
  const branch = { status: "open", hours: week("08:00", "22:00"), enforceHours: false, pausedUntil: null };
  it("takes orders out of hours unless the outlet says not to", () => {
    expect(branchState(branch, at(23)).accepting).toBe(true);
    expect(branchState({ ...branch, enforceHours: true }, at(23)).accepting).toBe(false);
    expect(branchState({ ...branch, enforceHours: true }, at(9)).accepting).toBe(true);
  });
  it("ends a timed pause by itself", () => {
    const paused = { ...branch, status: "paused", pausedUntil: at(12) };
    expect(branchState(paused, at(11, 59)).accepting).toBe(false);
    expect(branchState(paused, at(12)).accepting).toBe(true);
    expect(branchState({ ...branch, status: "paused" }, at(12)).accepting).toBe(false);
  });
});

describe("pausing", () => {
  it("takes a time that is still to come, up to a week away", () => {
    expect(checkPause(null, at(12))).toEqual({ ok: true, value: null });
    expect(checkPause(at(13).toISOString(), at(12))).toEqual({ ok: true, value: at(13) });
    expect(checkPause(at(12, 0, "2026-12-24"), at(12)).ok).toBe(true);
    expect(checkPause(at(12, 1, "2026-12-24"), at(12)).error).toMatch(/up to 7 days/);
    expect(checkPause(at(12), at(12)).error).toMatch(/still to come/);
    expect(checkPause("soon", at(12)).ok).toBe(false);
  });
  it("tells the team what happens next", () => {
    const outlet = (over, now) => {
      const branch = { status: "open", hours: week("08:00", "22:00"), enforceHours: true, pausedUntil: null, ...over };
      return outletStatus({ ...branch, state: branchState(branch, now) }, now);
    };
    expect(outlet({}, at(9))).toMatchObject({ label: "Open", line: "Taking orders. Closes at 10:00 pm." });
    expect(outlet({}, at(23))).toMatchObject({ label: "Outside hours", line: "Takes orders again tomorrow at 8:00 am." });
    expect(outlet({ status: "paused", pausedUntil: at(15) }, at(14))).toMatchObject({ label: "Paused", line: "Takes orders again at 3:00 pm." });
    expect(outlet({ status: "paused", pausedUntil: at(15) }, at(15)).label).toBe("Open");
    expect(outlet({ status: "closed" }, at(9)).label).toBe("Closed");
    expect(outlet({ archived: true }, at(9)).label).toBe("Archived");
  });
});

describe("archiving", () => {
  it("says what has to be finished first", () => {
    expect(archiveProblem({ orders: 0, shifts: 0, others: 1 })).toBe(null);
    expect(archiveProblem({ orders: 1, shifts: 0, others: 1 })).toBe("This outlet has 1 open order. Finish or cancel it first.");
    expect(archiveProblem({ orders: 3, shifts: 1, others: 1 })).toMatch(/3 open orders and an open till shift/);
    expect(archiveProblem({ orders: 0, shifts: 1, others: 1 })).toMatch(/open till shift/);
    expect(archiveProblem({ orders: 0, shifts: 0, others: 0 })).toMatch(/only outlet/);
  });
});

describe("printing", () => {
  it("falls back to the usual paper and card", () => {
    const usual = { paper: 80, autoKitchen: true, card: "medium" };
    for (const printPrefsText of [undefined, "", "{", "[]", '{"paper":72,"card":"constructor","autoKitchen":"yes"}']) expect(printPrefs({ printPrefs: printPrefsText })).toEqual(usual);
    expect(printPrefs(null)).toEqual(usual);
  });
  it("keeps what an outlet chose and nothing else", () => {
    expect(cleanPrint({ paper: "58", autoKitchen: false, card: "large", script: "x" })).toEqual({ paper: 58, autoKitchen: false, card: "large" });
  });
});

describe("outlet details", () => {
  it("takes phone numbers the way people write them", () => {
    for (const ok of ["", "080 4123 4567", "+91 98765-43210", "(080) 41234567"]) expect(checkPhone(ok)).toEqual({ ok: true, value: ok });
    for (const bad of ["12345", "call me", "98765 43210 99999 1", "98765<b>43210"]) expect(checkPhone(bad).ok).toBe(false);
  });
  it("wants 14 digits for a food licence", () => {
    expect(checkFssai("1001 2345 6789 01")).toEqual({ ok: true, value: "10012345678901" });
    expect(checkFssai("").ok).toBe(true);
    expect(checkFssai("1234").ok).toBe(false);
  });
  it("makes short codes that don't clash", () => {
    expect(suggestCode("Indiranagar")).toBe("IND");
    expect(suggestCode("Indiranagar", ["IND"])).toBe("INDI");
    expect(suggestCode("MG", ["MG"])).toBe("MG2");
  });
  it("checks a GSTIN's own check digit", () => {
    expect(checkGstin("").ok).toBe(true);
    expect(checkGstin("27AAPFU0939F1ZV").ok).toBe(true);
    expect(checkGstin("27AAPFU0939F1ZX").ok).toBe(false);
    expect(checkGstin("99AAPFU0939F1ZV").ok).toBe(false);
    expect(checkGstin("hello").ok).toBe(false);
  });
});
