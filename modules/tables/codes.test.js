import { describe, expect, it } from "vitest";
import { newQrCode, tableUrl } from "./codes";

describe("table codes", () => {
  it("makes unguessable codes", () => {
    const a = newQrCode();
    const b = newQrCode();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(20);
  });
  it("builds a validated café URL", () => {
    expect(tableUrl({ host: "cbtl.shoku.maplestudios.co.in", slug: "cbtl", code: "abc" })).toContain("/t/abc");
  });
  it("keeps the local port when printing a demo code", () => {
    expect(tableUrl({ host: "127.0.0.1:3419", code: "abc" })).toBe("http://127.0.0.1:3419/t/abc");
  });
});
