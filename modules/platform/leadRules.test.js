import { describe, expect, it } from "vitest";
import { dueState, readContact } from "./leadRules";

describe("reminders", () => {
  const on = (remindAt, stage = "contacted") => ({ remindAt, stage });

  it("turn over at midnight in India, not at midnight in London", () => {
    const the20th = "2026-12-19T18:30:00Z"; // the 20th, 00:00 in India
    expect(dueState(on(the20th), new Date("2026-12-19T18:29:00Z"))).toBe("later");
    expect(dueState(on(the20th), new Date("2026-12-19T18:31:00Z"))).toBe("today");
    expect(dueState(on(the20th), new Date("2026-12-20T18:29:00Z"))).toBe("today");
    expect(dueState(on(the20th), new Date("2026-12-20T18:31:00Z"))).toBe("overdue");
  });

  it("are over once a lead is won or lost", () => {
    for (const stage of ["won", "lost"]) expect(dueState(on("2026-12-01T00:00:00Z", stage))).toBeNull();
  });
});

describe("contact details", () => {
  const problemWith = (body, needs) => { try { readContact({ name: "Priya", ...body }, needs); return null; } catch (e) { return e.extra?.field; } };

  it("need one way to answer", () => {
    expect(problemWith({})).toBe("phone");
    expect(problemWith({ phone: "+91 98300 12345" })).toBeNull();
    expect(problemWith({ email: "priya@brew.in" })).toBeNull();
    expect(problemWith({ phone: "+91 98300 12345" }, { needsEmail: true })).toBe("email");
  });

  it("refuse what can't be a phone number or an address", () => {
    expect(problemWith({ phone: "call me" })).toBe("phone");
    expect(problemWith({ phone: "+91 98300 12345", email: "priya@" })).toBe("email");
  });
});
