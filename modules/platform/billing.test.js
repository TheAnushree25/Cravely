import { describe, expect, it } from "vitest";
import { dayRange, istInstant } from "@/modules/shared/time";
import { addMonths, endOfDay, invoiceAmounts, invoiceLines, invoiceState, nextPeriod, nextRenewal, openAmount } from "./billingRules";

describe("an invoice's amounts", () => {
  const sub = { price: 4999, cycle: "monthly", addOns: '[{"key":"sms","name":"SMS","price":500}]' };
  it("bills one month, or twelve of them once a year", () => {
    expect(invoiceLines("Growth", sub)).toEqual([{ label: "Growth plan, 1 month", amount: 4999 }, { label: "SMS, 1 month", amount: 500 }]);
    expect(invoiceLines("Growth", { ...sub, cycle: "annual" })).toEqual([{ label: "Growth plan, 12 months", amount: 59988 }, { label: "SMS, 12 months", amount: 6000 }]);
  });
  it("rounds GST to the rupee, so the parts always add up to the total", () => {
    expect(invoiceAmounts([{ amount: 4999 }], 18)).toEqual({ amount: 4999, tax: 900, total: 5899 });
    expect(invoiceAmounts([{ amount: 1999 }, { amount: 501 }], 18)).toEqual({ amount: 2500, tax: 450, total: 2950 });
    expect(invoiceAmounts([{ amount: 25 }], 18).tax).toBe(5);
    expect(invoiceAmounts([{ amount: 24 }], 18).tax).toBe(4);
    expect(invoiceAmounts([{ amount: 1999 }], 0)).toEqual({ amount: 1999, tax: 0, total: 1999 });
  });
  it("knows what is still open after a part payment, and that a void invoice owes nothing", () => {
    expect(openAmount({ status: "open", total: 5899, paid: 2000 })).toBe(3899);
    expect(openAmount({ status: "void", total: 5899, paid: 0 })).toBe(0);
    expect(openAmount({ status: "paid", total: 5899, paid: 5899 })).toBe(0);
  });
});

describe("an invoice's dates", () => {
  it("goes on the day after the last bill, without a gap or an overlap", () => {
    expect(nextPeriod({ cycle: "monthly", since: "2026-12-20" })).toEqual({ from: "2026-12-20", to: "2027-01-19" });
    expect(nextPeriod({ cycle: "monthly", since: "2026-12-20", billedTo: endOfDay("2027-01-19") })).toEqual({ from: "2027-01-20", to: "2027-02-19" });
    expect(nextPeriod({ cycle: "annual", since: "2026-12-20" })).toEqual({ from: "2026-12-20", to: "2027-12-19" });
  });
  it("starts where a café came back, not where it left", () => {
    expect(nextPeriod({ cycle: "monthly", since: "2027-06-05", billedTo: endOfDay("2027-01-19") }).from).toBe("2027-06-05");
  });
  it("keeps to the last day of short months", () => {
    expect([addMonths("2027-01-31", 1), addMonths("2028-01-31", 1), addMonths("2026-12-31", 2), addMonths("2026-12-01", -12)])
      .toEqual(["2027-02-28", "2028-02-29", "2027-02-28", "2025-12-01"]);
    expect(nextRenewal({ status: "active", cycle: "monthly", renewsAt: dayRange("2027-01-31").from }, istInstant("2027-03-15", 600))).toBe("2027-03-31");
  });
  it("renews today when today is the day, and never after a cancellation", () => {
    const sub = { status: "active", cycle: "monthly", renewsAt: dayRange("2026-12-20").from };
    expect(nextRenewal(sub, istInstant("2026-12-20", 1000))).toBe("2026-12-20");
    expect(nextRenewal(sub, istInstant("2026-12-21", 1))).toBe("2027-01-20");
    expect(nextRenewal({ ...sub, status: "cancelled" })).toBeNull();
  });
  it("is overdue from the morning after the last day to pay", () => {
    const invoice = { status: "open", dueAt: endOfDay("2026-12-27") };
    expect(invoiceState(invoice, istInstant("2026-12-27", 1439))).toBe("open");
    expect(invoiceState(invoice, istInstant("2026-12-28", 0))).toBe("overdue");
    expect(invoiceState({ ...invoice, status: "paid" }, istInstant("2027-12-28", 0))).toBe("paid");
  });
});
