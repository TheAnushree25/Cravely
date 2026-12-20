import { describe, expect, it } from "vitest";
import { cleanRate, cleanReward, cleanTiers, pointsFor } from "./rules";

describe("earning", () => {
  it("rounds down, like the bill does", () => {
    expect([pointsFor(100, 10), pointsFor(99, 10), pointsFor(350, 7)]).toEqual([10, 9, 24]);
  });
  it("takes whole numbers from 0 to 100", () => {
    expect([cleanRate("0"), cleanRate(100)]).toEqual([0, 100]);
    for (const bad of ["", null, -1, 101, 1.5, "ten"]) expect(() => cleanRate(bad)).toThrow();
  });
});

describe("tiers", () => {
  const tiers = (...list) => cleanTiers(list.map(([name, min]) => ({ name, min })));
  it("keeps a list that starts at zero and goes up", () => {
    expect(tiers(["Member", 0], [" Gold ", "500"])).toEqual([{ name: "Member", min: 0 }, { name: "Gold", min: 500 }]);
  });
  it("refuses any other list", () => {
    expect(() => cleanTiers([])).toThrow();
    expect(() => tiers(["Member", 10])).toThrow();
    expect(() => tiers(["Member", 0], ["Silver", 300], ["Gold", 300])).toThrow(/Gold/);
    expect(() => tiers(["Member", 0], ["member", 300])).toThrow();
    expect(() => tiers(["Member", 0], ["", 300])).toThrow(/name/);
    expect(() => tiers(["Member", 0], ["Gold", ""])).toThrow(/Gold/);
    expect(() => tiers(...Array.from({ length: 7 }, (_, i) => [`T${i}`, i]))).toThrow(/6/);
  });
});

describe("rewards", () => {
  it("keeps rupees and paise in step and ignores fields it doesn't know", () => {
    const money = cleanReward({ type: "discount", cost: "150", amount: "50", tenantId: "other" });
    expect(money).toMatchObject({ type: "discount", cost: 150, amount: 50, amountPaise: 5000, active: true });
    expect(money).not.toHaveProperty("tenantId");
    expect(cleanReward({ type: "freeItem", cost: 80, amount: 999, active: false })).toMatchObject({ amount: 0, amountPaise: 0, active: false });
  });
  it("refuses a reward that costs nothing or gives nothing", () => {
    expect(() => cleanReward({ type: "discount", cost: 0, amount: 50 })).toThrow();
    expect(() => cleanReward({ type: "discount", cost: 100, amount: 0 })).toThrow();
    expect(() => cleanReward({ type: "cash", cost: 100 })).toThrow();
  });
});
