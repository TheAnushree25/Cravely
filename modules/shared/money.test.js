import { describe, expect, it } from "vitest";
import { formatPaise, rupeesToPaise } from "./money";

describe("money", () => {
  it("converts whole rupees", () => {
    expect(rupeesToPaise(125)).toBe(12500);
  });
  it("formats odd paise", () => {
    expect(formatPaise(12550)).toBe("₹125.50");
  });
});
