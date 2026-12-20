import { describe, expect, it } from "vitest";
import { listPrice } from "../billingRules";
import { cohorts, KINDS, ledgerOf, monthEnds, monthLabel, monthOf, monthsEnding, movements, mrrAt, payingAt, planMix, retention, trialFunnel } from "./mrr";

const ist = (s) => new Date(`${s.length > 10 ? s.replace(" ", "T") : `${s}T12:00`}:00+05:30`);
const move = (tenantId, at, kind, delta) => ({ tenantId, kind, delta, at: ist(at) });
const sub = (tenantId, fields = {}) => ({ tenantId, planCode: "growth", status: "active", cycle: "monthly", price: 4999, addOns: "[]", startedAt: ist("2026-07-10"), trialEndsAt: null, ...fields });

// Asha upgrades. Bean tries it first, pays, leaves and comes back. Chai pays the whole time.
const MOVES = [
  move("asha", "2026-07-10", "new", 4999), move("asha", "2026-09-05", "expansion", 5000), move("asha", "2026-11-20", "contraction", -2000),
  move("bean", "2026-07-20", "new", 0), move("bean", "2026-08-03", "new", 1999), move("bean", "2026-10-15", "churn", -1999), move("bean", "2026-12-02", "reactivation", 1999),
  move("chai", "2026-08-31", "new", 1000),
];
const SUBS = [
  sub("asha", { price: 7999 }), sub("bean", { planCode: "starter", price: 1999, startedAt: ist("2026-07-20"), trialEndsAt: ist("2026-08-03") }),
  sub("chai", { planCode: "starter", price: 1000, startedAt: ist("2026-08-31") }),
];
const ledger = ledgerOf(MOVES, SUBS);
const now = ist("2026-12-20"), span = monthsEnding("2026-12", 6);

describe("months on India's clock", () => {
  it("turns at midnight in India, not in London", () => {
    expect(monthOf("2026-07-31T18:29:59Z")).toBe("2026-07");
    expect(monthOf("2026-07-31T18:30:00Z")).toBe("2026-08");
    const late = ledgerOf([move("x", "2026-07-31 23:59", "new", 10), move("y", "2026-08-01 00:00", "new", 20)], []);
    expect(movements(late, ["2026-07", "2026-08"]).map((m) => m.new)).toEqual([1000, 2000]);
  });
  it("counts back over the new year", () => {
    expect(monthsEnding("2027-02", 4)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(monthLabel("2026-12")).toBe("Dec 2026");
  });
});

describe("movements", () => {
  it("add up: opening plus every column is the closing amount, month after month", () => {
    const rows = movements(ledger, span);
    expect(rows).toHaveLength(6);
    rows.forEach((r, i) => {
      expect(r.opening + KINDS.reduce((sum, kind) => sum + r[kind], 0)).toBe(r.closing);
      if (i) expect(r.opening).toBe(rows[i - 1].closing);
    });
    expect(rows.map((r) => r.closing)).toEqual([499_900, 799_800, 1_299_800, 1_099_900, 899_900, 1_099_800]);
    expect(rows.at(-1).closing).toBe(mrrAt(ledger, now));
  });
  it("carries over what came in before the first month, and keeps a quiet month", () => {
    const rows = movements(ledger, ["2026-09", "2026-10"]);
    expect(rows[0]).toMatchObject({ opening: 799_800, expansion: 500_000, net: 500_000 });
    expect(movements(ledger, ["2027-01"])[0]).toMatchObject({ opening: 1_099_800, net: 0, closing: 1_099_800 });
  });
  it("tells a café that left from one that came back", () => {
    const rows = movements(ledger, span);
    expect(rows[3]).toMatchObject({ month: "2026-10", churn: -199_900, reactivation: 0 });
    expect(rows[5]).toMatchObject({ month: "2026-12", reactivation: 199_900, new: 0 });
    expect(payingAt(ledger, ist("2026-11-01")).has("bean")).toBe(false);
    expect(payingAt(ledger, now).size).toBe(3);
  });
  it("knows nothing about the months before the first subscription, which isn't the same as zero", () => {
    expect(monthEnds(ledger, ["2026-06", "2026-07"]).map((m) => m.paise)).toEqual([null, 499_900]);
    expect(monthEnds([], ["2026-07"])[0].paise).toBeNull();
  });
});

describe("cafés from before movements were written down", () => {
  it("count from the day their subscription began, so the total matches the subscriptions", () => {
    const old = [sub("old", { price: 9999, startedAt: ist("2026-05-01") }), sub("gone", { status: "cancelled", startedAt: ist("2026-05-01") }), sub("trying", { status: "trialing", startedAt: ist("2026-05-01") })];
    const books = ledgerOf([move("old", "2026-09-01", "expansion", 5000), move("gone", "2026-10-01", "churn", -4999)], old);
    expect(mrrAt(books, ist("2026-06-01"))).toBe((4999 + 4999) * 100);
    expect(mrrAt(books, now)).toBe(9999 * 100);
  });
});

describe("plans", () => {
  const plans = [{ code: "starter", name: "Starter", active: true }, { code: "growth", name: "Growth", active: true }, { code: "big", name: "Big", active: true }, { code: "old", name: "Old", active: false }];
  it("counts a yearly plan as a twelfth a month, add-ons included, and a trial as nothing", () => {
    const price = listPrice({ price: 4999, annualPrice: 49_990 }, "annual");
    expect(price).toBe(4166);
    const rows = planMix(plans, [sub("a", { cycle: "annual", price, addOns: '[{"key":"till","name":"Till","price":500}]' }), sub("b", { status: "trialing" }), sub("c", { status: "cancelled" })]);
    expect(rows).toEqual([
      { code: "starter", name: "Starter", offered: true, cafes: 0, trials: 0, paise: 0 },
      { code: "growth", name: "Growth", offered: true, cafes: 1, trials: 1, paise: 466_600 },
      { code: "big", name: "Big", offered: true, cafes: 0, trials: 0, paise: 0 },
    ]);
  });
  it("brings in what the ledger says", () => {
    expect(planMix(plans, SUBS).reduce((sum, p) => sum + p.paise, 0)).toBe(mrrAt(ledger, now));
  });
});

describe("trials", () => {
  const trial = (id, status, ends, fields) => sub(id, { status, startedAt: ist("2026-11-01"), trialEndsAt: ends && ist(ends), ...fields });
  const subs = [
    trial("pays", "active", "2026-11-14"), trial("late", "past_due", "2026-11-14"), trial("left", "cancelled", "2026-11-14"), trial("gave up", "cancelled", "2026-11-14"),
    trial("ran out", "trialing", "2026-12-01"), trial("running", "trialing", "2026-12-31"), trial("no end", "trialing", null),
    trial("earlier", "active", "2026-02-01", { startedAt: ist("2026-01-01") }), sub("never tried", { startedAt: ist("2026-11-01") }),
  ];
  it("follows each trial to its end, and only rates those that are over", () => {
    const books = ledgerOf([move("left", "2026-11-14", "new", 100), move("left", "2026-12-01", "churn", -100)], subs);
    expect(trialFunnel(subs, books, ist("2026-10-01"), now)).toEqual({ started: 7, converted: 3, ended: 2, running: 2, rate: 60 });
  });
  it("has no rate while none is over", () => {
    expect(trialFunnel([trial("running", "trialing", "2026-12-31")], [], ist("2026-10-01"), now)).toMatchObject({ running: 1, rate: null });
  });
});

describe("staying", () => {
  it("compares the same cafés at two moments, with and without their upgrades", () => {
    // In September Asha (₹4,999), Bean and Chai paid ₹7,998. By November Asha pays ₹9,999 and Bean is gone.
    expect(retention(ledger, ist("2026-09-01"), ist("2026-11-01"))).toEqual({ net: 138, gross: 75 });
    expect(retention(ledger, ist("2026-01-01"), now)).toBeNull();
  });
  it("follows the cafés that began together, and says when it is too early", () => {
    const rows = cohorts(ledger, span, [1, 3], now);
    expect(rows[0]).toEqual({ month: "2026-07", cafes: 1, after: [1, 1], now: 1 });
    expect(rows[1]).toEqual({ month: "2026-08", cafes: 2, after: [2, 1], now: 2 });
    expect(rows[4]).toEqual({ month: "2026-11", cafes: 0, after: [null, null], now: 0 });
  });
});
