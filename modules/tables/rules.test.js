import { describe, expect, it } from "vitest";
import { byLabel, nextLabels, normalizeLabel, sameLabel } from "./rules";

describe("table names", () => {
  it("tidies what was typed", () => {
    expect(normalizeLabel("  Window   seat ")).toBe("Window seat");
    expect(normalizeLabel("x".repeat(50))).toHaveLength(30);
    expect(normalizeLabel(null)).toBe("");
  });
  it("sees the same name in other letters and spaces", () => {
    expect(sameLabel("t7", " T7 ")).toBe(true);
    expect(sameLabel("T7", "T17")).toBe(false);
  });
  it("fills the gaps first and skips names in use", () => {
    expect(nextLabels(["T1", "t2", "T4", "Garden"], 3)).toEqual(["T3", "T5", "T6"]);
  });
  it("sorts the way people count", () => {
    const rows = ["T10", "T2", "T1"].map((label) => ({ label, sort: 0 }));
    expect(rows.sort(byLabel).map((r) => r.label)).toEqual(["T1", "T2", "T10"]);
  });
});
