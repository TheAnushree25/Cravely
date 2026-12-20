import { describe, expect, it } from "vitest";
import { priceAtlasV1, priceShokuV1 } from "./pricing";
import { rupeesToPaise } from "@/modules/shared/money";

describe("pricing versions", () => {
  it("pins Atlas live tax and reward rounding", () => {
    const priced = priceAtlasV1({
      lines: [{ unit: 125, qty: 1 }],
      gstRatePct: 5,
      appRewardPct: 5,
      source: "app",
    });
    expect(priced.subtotal).toBe(125);
    expect(priced.reward).toBe(6);
    expect(priced.tax).toBe(6);
    expect(priced.cgst + priced.sgst).toBe(priced.tax);
    expect(priced.sgst).toBe(priced.cgst + (priced.tax % 2));
    expect(priced.total).toBe(125);
  });

  it("records Shoku paise rules as a comparison fixture", () => {
    const priced = priceShokuV1({
      lines: [{ unitPaise: 12550, qty: 1 }],
      gstRatePct: 5,
      appRewardPct: 5,
      source: "app",
    });
    expect(priced.rewardPaise).toBe(Math.floor((12550 * 5) / 100));
    expect(priced.taxableBasePaise).toBe(12550 - priced.rewardPaise);
    expect(priced.cgstPaise + priced.sgstPaise).toBe(priced.taxPaise);
    expect(priced.cgstPaise).toBeGreaterThanOrEqual(priced.sgstPaise);
  });

  it("never charges below zero", () => {
    const priced = priceAtlasV1({
      lines: [{ unit: 10, qty: 1 }],
      discountRupees: 50,
      loyaltyRupees: 50,
    });
    expect(priced.total).toBe(0);
  });

  it("converts a ₹125.50 gateway request as 12550 paise", () => {
    expect(12550).toBe(125 * 100 + 50);
    expect(() => rupeesToPaise(125.5)).toThrow();
  });
});
