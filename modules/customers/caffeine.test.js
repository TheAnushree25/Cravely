import { describe, expect, it } from "vitest";
import { caffeineText, sumCaffeine } from "./caffeine";

const cup = (caffeine, qty = 1) => ({ caffeine, qty });
const say = (...lines) => caffeineText(sumCaffeine(lines));

describe("caffeine today", () => {
  it("adds up every cup", () => {
    expect(sumCaffeine([cup(95, 2), cup(40)])).toMatchObject({ mg: 230, partial: false });
  });
  it("says at least when a drink's caffeine isn't known", () => {
    expect(say(cup(95), cup(null)).amount).toBe("At least 95 mg");
    expect(say(cup(95), cup(0)).amount).toBe("95 mg");
  });
  it("doesn't turn unknown into zero", () => {
    expect(say(cup(null)).amount).toBe("Not known");
  });
  it("stays away when there is nothing to say", () => {
    expect(say()).toBeNull();
    expect(say(cup(0))).toBeNull();
  });
  it("mentions the usual daily amount, and when it is passed", () => {
    expect(say(cup(400)).note).toMatch(/under 400 mg/);
    expect(say(cup(401)).note).toMatch(/over the 400 mg/);
  });
});
