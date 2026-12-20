import { describe, expect, it } from "vitest";
import { ledgerWords, maskEmail, maskPhone, realEmail, tierRange } from "./tiers";

const TIERS = [{ name: "Gold", min: 800 }, { name: "Member", min: 0 }, { name: "Silver", min: 300 }];

describe("tiers", () => {
  it("covers every balance exactly once, whatever the order they were saved in", () => {
    expect(tierRange(TIERS, "Member")).toEqual({ from: null, below: 300 });
    expect(tierRange(TIERS, "Silver")).toEqual({ from: 300, below: 800 });
    expect(tierRange(TIERS, "Gold")).toEqual({ from: 800, below: null });
    expect(tierRange(TIERS, "Platinum")).toBe(null);
  });
});

describe("contact details", () => {
  it("keeps only enough to recognise somebody", () => {
    expect(maskPhone("+919876543210")).toBe("•••• 3210");
    expect(maskEmail("asha@example.com")).toBe("a•••@example.com");
    expect([maskPhone(null), maskEmail("")]).toEqual(["", ""]);
  });
  it("never shows the made-up address of a guest who only gave a number", () => {
    expect(realEmail("p919876543210@phone.shoku")).toBe("");
    expect(maskEmail("p919876543210@phone.shoku")).toBe("");
  });
});

it("says in plain words why points moved", () => {
  expect(["sale", "Late order"].map(ledgerWords)).toEqual(["Earned on an order", "Late order"]);
});
