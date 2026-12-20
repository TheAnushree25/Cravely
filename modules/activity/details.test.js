import { describe, expect, it } from "vitest";
import { detailsOf, masked, targetOf } from "./details";

describe("what a log entry says", () => {
  it("puts stored values into words", () => {
    expect(detailsOf({ from: "cashier", to: "manager" })).toBe("Was Cashier, now Manager");
    expect(detailsOf({ role: "cashier", outlets: ["Main", "Annex"], again: true })).toBe("Cashier, Main, Annex, new link");
    expect(detailsOf({ difference: -50, note: "Gave wrong change" })).toBe("₹50 short, Gave wrong change");
    expect([detailsOf({ variance: 0 }), detailsOf({ difference: 12.5 })]).toEqual(["Matched the count", "₹12.50 over"]);
    expect(detailsOf({ created: 3, updated: 0, skipped: 1 })).toBe("3 added, 0 changed, 1 skipped");
    expect(detailsOf({ fields: ["enforceHours", "name"] })).toBe("Enforce hours, name");
    expect([detailsOf({ available: false }), detailsOf({ available: true }), detailsOf({})]).toEqual(["Sold out", "Back on sale", ""]);
    expect(detailsOf({ reason: "Wrong table", amount: 480, approvedBy: "Meera" })).toBe("Wrong table, ₹480, approved by Meera");
    expect(detailsOf({ state: "done", amount: 1250, method: "upi", reference: "RF-7" })).toBe("Paid back, ₹1,250, UPI, reference RF-7");
    expect(detailsOf({ from: "open", to: "paused", until: "2026-12-20T14:30:00.000Z" })).toMatch(/^Was Open, now Paused, until .*8:00 pm$/);
    expect([detailsOf({ stars: 1 }), detailsOf({ people: 12 }), detailsOf({ added: 4 }), detailsOf({ added: true })]).toEqual(["1 star", "12 people", "4 added", "Added"]);
  });
  it("still shows details nobody wrote words for, and never raw data", () => {
    expect(detailsOf({ amountPaise: 12050, tableNumber: 4, urgent: false })).toBe("Amount: ₹120.50, table number: 4, not urgent");
    expect(detailsOf({ orderId: "cmj4x", before: { a: 1 }, empty: "", list: [] })).toBe("");
    expect(detailsOf({ outlets: "Main", fields: 3 })).toBe("Outlets: Main, fields: 3"); // an unexpected shape doesn't break the page
  });
  it("masks contact details wherever they are", () => {
    expect(masked("asha.rao@example.com")).toBe("a•••@example.com");
    expect(masked("p919876543210@phone.shoku")).toBe("number ending 3210");
    expect(detailsOf({ reason: "Called +91 98765 43210, wrote to asha@example.com" })).toBe("Called number ending 3210, wrote to a•••@example.com");
    expect([masked("INV/2026-27/000123"), masked("MAIN-0042"), masked("₹12,34,567"), masked("2026-12-20")]).toEqual(["INV/2026-27/000123", "MAIN-0042", "₹12,34,567", "2026-12-20"]);
    expect([targetOf("cmj4x8k2p0000v8l4h3g2f1d0"), targetOf("Masala chai")]).toEqual(["", "Masala chai"]);
  });
});
