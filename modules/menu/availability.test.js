import { describe, expect, it } from "vitest";
import { backTime } from "./availability";
import { isSoldOut } from "./rules";

const at = (day, time) => new Date(`2026-12-${day}T${time}:00+05:30`); // the 20th is a Sunday
const hours = (open, close, closedOn = []) => JSON.stringify(Array.from({ length: 7 }, (_, day) => ({ open, close, closed: closedOn.includes(day) })));
const DAY = hours("08:00", "23:00"), NIGHT = hours("18:00", "01:00");

describe("when a sold-out item comes back", () => {
  it("counts hours from now, also past midnight", () => {
    expect(backTime("1h", DAY, at(20, "15:10"))).toEqual(at(20, "16:10"));
    expect(backTime("2h", NIGHT, at(20, "23:30"))).toEqual(at(21, "01:30"));
    expect(backTime("hold", DAY, at(20, "15:10"))).toBeNull();
  });
  it("takes the rest of the day until the outlet closes", () => {
    expect(backTime("today", DAY, at(20, "15:10"))).toEqual(at(20, "23:00"));
    expect(backTime("today", DAY, at(20, "07:00"))).toEqual(at(20, "23:00")); // set before opening
    expect(backTime("today", NIGHT, at(21, "00:30"))).toEqual(at(21, "01:00")); // still Sunday night
  });
  it("ends the day at midnight when the outlet has closed already or stays closed", () => {
    expect(backTime("today", DAY, at(20, "23:20"))).toEqual(at(21, "00:00"));
    expect(backTime("today", hours("08:00", "23:00", [0]), at(20, "12:00"))).toEqual(at(21, "00:00"));
  });
  it("finds tomorrow's opening, skipping days the outlet is closed", () => {
    expect(backTime("tomorrow", DAY, at(20, "15:10"))).toEqual(at(21, "08:00"));
    expect(backTime("tomorrow", NIGHT, at(21, "00:30"))).toEqual(at(21, "18:00")); // Sunday night's tomorrow is Monday
    expect(backTime("tomorrow", hours("08:00", "23:00", [1, 2]), at(20, "15:10"))).toEqual(at(23, "08:00"));
    expect(backTime("tomorrow", hours("08:00", "23:00", [0, 1, 2, 3, 4, 5, 6]), at(20, "15:10"))).toEqual(at(21, "08:00"));
  });
});

describe("sold out right now", () => {
  it("ends by itself at the return time, before anything tidies the row", () => {
    const now = at(20, "15:00"), row = (backAt, available = false) => ({ available, backAt });
    expect(isSoldOut(undefined, now)).toBe(false);
    expect(isSoldOut(row(null, true), now)).toBe(false);
    expect(isSoldOut(row(null), now)).toBe(true);
    expect(isSoldOut(row(at(20, "15:01")), now)).toBe(true);
    expect(isSoldOut(row(at(20, "15:00")), now)).toBe(false);
  });
});
