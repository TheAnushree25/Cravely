import { describe, expect, it } from "vitest";
import { change, changeText, dayText, fillSteps, percentOf, periodOf, pointsText, stepsOf, weekday } from "./periods";

const ist = (s) => new Date(`${s.replace(" ", "T")}:00+05:30`);
const now = ist("2026-03-12 10:30");

describe("which days a report covers", () => {
  it("starts and ends at midnight in India", () => {
    const p = periodOf({ range: "yesterday" }, now);
    expect([p.first, p.last, p.days, p.running]).toEqual(["2026-03-11", "2026-03-11", 1, false]);
    expect([p.from, p.to]).toEqual([ist("2026-03-11 00:00"), ist("2026-03-12 00:00")]);
    expect(p.before).toEqual({ from: ist("2026-03-10 00:00"), to: ist("2026-03-11 00:00") });
    expect(periodOf({ range: "today" }, ist("2026-03-12 00:10")).first).toBe("2026-03-12"); // still the 11th in UTC
  });
  it("compares a day that is still running with the same part of the day before", () => {
    const p = periodOf({ range: "today" }, now);
    expect([p.running, p.to, p.before.to]).toEqual([true, now, ist("2026-03-11 10:30")]);
    const week = periodOf({ range: "7" }, now);
    expect([week.first, week.days, week.before.from, week.before.to]).toEqual(["2026-03-06", 7, ist("2026-02-27 00:00"), ist("2026-03-05 10:30")]);
  });
  it("takes own dates up to a leap year and refuses what makes no sense", () => {
    expect(periodOf({ range: "own", first: "2024-01-01", last: "2024-12-31" }, now).days).toBe(366);
    for (const [first, last] of [["2024-01-01", "2025-01-01"], ["2026-03-02", "2026-03-01"], ["2026-03-01", "2026-03-13"], ["2026-02-30", "2026-03-01"], [undefined, "2026-03-01"]]) {
      expect(() => periodOf({ range: "own", first, last }, now)).toThrow();
    }
    expect(periodOf({ range: "toString" }, now).days).toBe(30);
    expect(periodOf({}, now).days).toBe(30);
  });
});

describe("the steps of a chart", () => {
  it("uses hours, days or weeks, whichever can be read", () => {
    const unit = (days) => { const s = stepsOf({ first: "2026-01-01", days }); return [s.unit, s.labels.length]; };
    expect([unit(1), unit(92), unit(93), unit(366)]).toEqual([["hour", 24], ["day", 92], ["week", 14], ["week", 53]]);
  });
  it("keeps no sales apart from not known", () => {
    const period = periodOf({ range: "today" }, now), steps = stepsOf(period);
    const values = fillSteps(period, steps, new Map([[9, 500]]), ist("2026-03-12 08:15"));
    expect(values.slice(6, 12)).toEqual([null, null, 0, 500, 0, null]); // opened at 8, now it is half past ten
    expect(fillSteps(period, steps, new Map(), undefined).every((v) => v === null)).toBe(true);
  });
});

describe("how a change is told", () => {
  it("never turns a missing past into a number", () => {
    expect([change(500, 0), change(null, 400), change(0, 400), change(400, 400), change(150, 100)]).toEqual([null, null, -100, 0, 50]);
    expect([percentOf(1, 0), percentOf(0, 4), percentOf(1, 3)]).toEqual([null, 0, 33]);
    expect([changeText(null), changeText(0, "yesterday"), changeText(12, "yesterday"), changeText(-5, "yesterday")])
      .toEqual(["No earlier data", "Same as yesterday", "+12% on yesterday", "-5% on yesterday"]);
    expect([pointsText(40, null), pointsText(40, 35, "last week")]).toEqual(["No earlier data", "+5 points on last week"]);
  });
  it("puts a day next to the same weekday in one sentence", () => {
    const sold = (orders, rupees) => ({ orders, salesPaise: rupees * 100 }), than = `last ${weekday("2026-12-19")}`;
    expect([dayText(sold(4, 112), sold(3, 100), than), dayText(sold(4, 92), sold(3, 100), than), dayText(sold(4, 100), sold(3, 100), than)])
      .toEqual(["12% more than last Saturday", "8% less than last Saturday", "The same as last Saturday"]);
    expect([dayText(sold(4, 100), sold(0, 0), than), dayText(sold(0, 0), sold(3, 1250), than)]).toEqual(["Nothing was sold last Saturday", "₹1,250 was sold last Saturday"]);
  });
});
