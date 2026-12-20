import { describe, expect, it } from "vitest";
import { canTransition, dinerCopy } from "./transitions";

describe("order transitions", () => {
  it("keeps unpaid tickets out of prep", () => {
    expect(canTransition("placed", "preparing", { paid: false, role: "cashier" })).toBe(false);
    expect(canTransition("placed", "preparing", { paid: true, role: "cashier" })).toBe(true);
  });
  it("rejects skips and reversals", () => {
    expect(canTransition("placed", "ready", { paid: true, role: "manager" })).toBe(false);
    expect(canTransition("ready", "preparing", { paid: true, role: "manager" })).toBe(false);
  });
  it("tells the truth about unpaid food", () => {
    expect(dinerCopy({ status: "placed", paymentStatus: "pending" })).toMatch(/Awaiting payment/);
  });
});
