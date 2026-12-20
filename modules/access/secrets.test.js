import { describe, expect, it } from "vitest";
import { hashSecret, secretMatches } from "./secrets";

describe("secrets", () => {
  it("knows the right value from the wrong one", async () => {
    const hash = await hashSecret("filter coffee");
    expect(await secretMatches("filter coffee", hash)).toBe(true);
    expect(await secretMatches("filter coffe", hash)).toBe(false);
  });
  it("never accepts anything for an account without a password", async () => {
    for (const none of ["", null, undefined, "plain-text", "$2a$10$short"]) expect(await secretMatches("", none), String(none)).toBe(false);
  });
  it("does the same work when there is no account, so the time gives nothing away", async () => {
    const hash = await hashSecret("x");
    const time = async (h) => { const t = performance.now(); for (let i = 0; i < 4; i++) await secretMatches("guess", h); return performance.now() - t; };
    await time(hash);
    const [real, none] = [await time(hash), await time(null)];
    expect(none).toBeGreaterThan(real * 0.4);
  });
});
