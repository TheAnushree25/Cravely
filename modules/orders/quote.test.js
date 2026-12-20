import { describe, expect, it } from "vitest";
import { priceAtlasV1 } from "./pricing";

describe("quote totals", () => {
  it("keeps atlas-v1 tax on the original subtotal", () => {
    const priced = priceAtlasV1({ lines: [{ unit: 345, qty: 1 }] });
    expect(priced.subtotal).toBe(345);
    expect(priced.tax).toBe(17);
    expect(priced.reward).toBe(17);
    expect(priced.total).toBe(345);
    expect(priced.version).toBe("atlas-v1");
  });
});
