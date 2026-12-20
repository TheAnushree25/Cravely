import { describe, expect, it } from "vitest";
import { listPrice, monthlyTotal, moveKind, overLimit, readPlanForm, revenueOf, subState } from "./billingRules";

const form = { price: "4999", yearly: "", maxBranches: "3", maxStaff: "20", addOns: [] };

describe("editing a plan", () => {
  it("reads an empty limit as no limit and a yearly price as twelve equal months", () => {
    expect(readPlanForm({ ...form, yearly: "4200", maxBranches: "", id: "x", sort: 9 }, [])).toEqual({
      price: 4999, annualPrice: 50400, maxBranches: null, maxStaff: 20, addOns: "[]", active: true,
    });
    expect(readPlanForm(form, []).annualPrice).toBeNull();
  });
  it("refuses anything that isn't a whole amount or a real limit", () => {
    for (const wrong of [{ price: "" }, { price: "49.5" }, { price: -1 }, { yearly: "abc" }, { maxStaff: 0 }, { maxBranches: "two" }]) {
      expect(() => readPlanForm({ ...form, ...wrong }, []), JSON.stringify(wrong)).toThrow();
    }
  });
  it("keeps the key of an add-on when it is renamed, and gives a new one its own", () => {
    const had = [{ key: "sms", name: "SMS", price: 500 }];
    const addOns = [{ key: "sms", name: "Text messages", price: "600" }, { name: "SMS", price: 100 }, { key: "made-up", name: "Printer", price: 0 }];
    expect(JSON.parse(readPlanForm({ ...form, addOns }, had).addOns)).toEqual([
      { key: "sms", name: "Text messages", price: 600 }, { key: "sms-2", name: "SMS", price: 100 }, { key: "printer", name: "Printer", price: 0 },
    ]);
    expect(() => readPlanForm({ ...form, addOns: [{ name: "SMS", price: 1 }, { name: "sms", price: 2 }] }, [])).toThrow("same name");
    expect(() => readPlanForm({ ...form, addOns: [{ name: " ", price: 1 }] }, [])).toThrow("name");
  });
});

describe("what a café pays", () => {
  const sub = { status: "active", price: 1500, cycle: "annual", addOns: '[{"key":"sms","name":"SMS","price":500},{"key":"broken"}]' };
  it("uses the yearly price only for cafés that pay yearly, and only when there is one", () => {
    const plan = { price: 4999, annualPrice: 50400 };
    expect([listPrice(plan, "annual"), listPrice(plan, "monthly"), listPrice({ ...plan, annualPrice: null }, "annual")]).toEqual([4200, 4999, 4999]);
  });
  it("counts add-ons, and nothing for a trial or a cancelled café", () => {
    expect(monthlyTotal(sub)).toBe(2000);
    expect(["active", "past_due", "trialing", "cancelled"].map((status) => revenueOf({ ...sub, status }))).toEqual([2000, 2000, 0, 0]);
  });
  it("names every movement", () => {
    expect([moveKind(0, 5), moveKind(0, 5, true), moveKind(5, 9), moveKind(9, 5), moveKind(5, 0), moveKind(5, 5)])
      .toEqual(["new", "reactivation", "expansion", "contraction", "churn", null]);
  });
  it("notices that a trial is over or a payment late without a stored change", () => {
    const now = new Date("2026-12-20T10:00:00Z"), before = new Date("2026-12-19T18:29:59Z"), after = new Date("2026-12-21T18:29:59Z");
    const trial = (trialEndsAt) => subState({ status: "trialing", trialEndsAt }, false, now);
    expect([trial(before), trial(after), trial(null)]).toEqual(["trial_over", "trialing", "trialing"]);
    expect([subState(sub, true, now), subState({ ...sub, status: "past_due" }, false, now), subState({ ...sub, status: "cancelled" }, true, now)]).toEqual(["past_due", "active", "cancelled"]);
  });
  it("is over a limit only when there is one", () => {
    expect([overLimit({ used: 3, limit: 3 }), overLimit({ used: 4, limit: 3 }), overLimit({ used: 400, limit: null })]).toEqual([false, true, false]);
  });
});
