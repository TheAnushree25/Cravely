import { describe, expect, it } from "vitest";
import { addDays, ago, clock, dayRange, friendlyDay, isDateStr, istInstant, istParts, minutesBetween, parseClock, spell } from "./time";

describe("India time", () => {
  it("reads the wall clock whatever the server's zone is", () => {
    expect(istParts(new Date("2026-12-17T20:00:00Z"))).toEqual({ dateStr: "2026-12-18", minutes: 90, dow: 5 });
  });
  it("turns a date and minutes into an instant and back", () => {
    const at = istInstant("2026-12-17", 9 * 60 + 30);
    expect(at.toISOString()).toBe("2026-12-17T04:00:00.000Z");
    expect(istParts(at)).toMatchObject({ dateStr: "2026-12-17", minutes: 570 });
  });
  it("lets closing time run past midnight", () => {
    expect(istParts(istInstant("2026-12-17", 25 * 60))).toMatchObject({ dateStr: "2026-12-18", minutes: 60 });
  });
  it("covers exactly one India day", () => {
    const { from, to } = dayRange("2026-12-17");
    expect(minutesBetween(from, to)).toBe(1440);
    expect(from.toISOString()).toBe("2026-12-16T18:30:00.000Z");
  });
  it("rejects dates and times that don't exist", () => {
    expect(isDateStr("2026-02-30")).toBe(false);
    expect(isDateStr("2026-02-28")).toBe(true);
    expect(parseClock("24:10")).toBe(null);
    expect(parseClock("8:05")).toBe(485);
  });
  it("crosses month ends", () => expect(addDays("2026-12-31", 1)).toBe("2027-01-01"));
  it("writes times the way people say them", () => {
    const now = new Date("2026-12-17T10:00:00Z");
    expect(clock(now)).toBe("3:30 pm");
    expect(friendlyDay(now, now)).toBe("Today");
    expect(friendlyDay(istInstant("2026-12-18", 600), now)).toBe("Tomorrow");
    expect(ago(new Date(now.getTime() - 125 * 60000), now)).toBe("2 hrs 5 mins ago");
    expect(spell(1)).toBe("1 min");
  });
});
