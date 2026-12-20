import { describe, expect, it } from "vitest";
import { changed, dueFrom, dueText, MOVES } from "./supportRules";

const at = (time) => new Date(`2026-12-20T${time}:00Z`);
const asked = at("06:00"); // when it became our turn
const ticket = (extra) => ({ status: "open", priority: "medium", dueAt: dueFrom(asked, "medium"), closedAt: null, ...extra });
const hours = (from, to) => (to - from) / 3_600_000;

describe("when an answer is due", () => {
  it("follows the priority", () => {
    expect(["urgent", "high", "medium", "low"].map((p) => hours(asked, dueFrom(asked, p)))).toEqual([4, 8, 24, 72]);
  });
  it("counts from the start when the priority changes", () => {
    const now = changed(ticket(), { priority: "urgent" }, at("09:00"));
    expect(now).toMatchObject({ priority: "urgent", status: "open", dueAt: at("10:00") });
    expect(changed({ ...ticket(), ...now }, { priority: "medium" }, at("09:30")).dueAt).toEqual(ticket().dueAt);
  });
  it("starts again when it becomes our turn, but not while it already is", () => {
    expect(changed(ticket({ status: "awaiting_cafe" }), { status: "open" }, at("12:00")).dueAt).toEqual(dueFrom(at("12:00"), "medium"));
    expect(changed(ticket(), { status: "open" }, at("12:00")).dueAt).toEqual(ticket().dueAt);
  });
});

describe("closing", () => {
  it("keeps the moment it was closed and clears it when opened again", () => {
    const closed = changed(ticket(), { status: "closed" }, at("08:00"));
    expect(closed.closedAt).toEqual(at("08:00"));
    expect(changed({ ...ticket(), ...closed }, { priority: "high" }, at("09:00"))).toMatchObject({ status: "closed", closedAt: at("08:00") });
    expect(changed({ ...ticket(), ...closed }, { status: "open" }, at("10:00"))).toMatchObject({ closedAt: null, dueAt: dueFrom(at("10:00"), "medium") });
    expect(changed({ ...ticket(), ...closed }, { status: "awaiting_cafe" }, at("10:00")).closedAt).toBeNull();
  });
  it("leads nowhere but back to open", () => expect(MOVES.closed).toEqual(["open"]));
});

describe("what the list says", () => {
  const due = at("12:00");
  const says = (extra, now) => dueText(ticket({ dueAt: due, ...extra }), at(now));
  it("warns two hours ahead and tells how late it is", () => {
    expect(says({}, "07:00")).toEqual({ text: "Due in 5 hrs", tone: "calm" });
    expect(says({}, "10:00")).toEqual({ text: "Due in 2 hrs", tone: "warn" });
    expect(says({}, "12:00")).toEqual({ text: "Due now", tone: "bad" });
    expect(says({}, "12:45")).toEqual({ text: "Late by 45 mins", tone: "bad" });
    expect(dueText(ticket({ dueAt: due }), new Date("2026-12-23T12:00:00Z")).text).toBe("Late by 3 days");
  });
  it("never calls it late while the café has to answer", () => {
    expect(says({ status: "awaiting_cafe" }, "18:00").text).toBe("Waiting for the café");
    expect(says({ status: "closed", closedAt: at("09:00") }, "18:00").text).toMatch(/^Closed /);
  });
});
