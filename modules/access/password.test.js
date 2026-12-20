import { describe, expect, it } from "vitest";
import { cleanEmail, passwordProblem } from "./password";

describe("passwords", () => {
  it("takes an ordinary phrase", () => {
    expect(passwordProblem("filter coffee at six")).toBe(null);
    expect(passwordProblem("कॉफ़ीकॉफ़ी चाय")).toBe(null);
  });
  it("refuses short, long, guessable and unprintable ones", () => {
    expect(passwordProblem("")).toBe("short");
    expect(passwordProblem(undefined)).toBe("short");
    expect(passwordProblem("seven77")).toBe("short");
    expect(passwordProblem("x9".repeat(40))).toBe("long");
    expect(passwordProblem("न".repeat(25))).toBe("long"); // 25 letters but 75 bytes
    expect(passwordProblem("PassWord123")).toBe("easy");
    expect(passwordProblem("zzzzzzzzzz")).toBe("easy");
    expect(passwordProblem("          ")).toBe("easy");
    expect(passwordProblem("good\u0000enough")).toBe("odd");
  });
  it("refuses the person's own address", () => {
    expect(passwordProblem("riya.sen@cafe.in", { email: "Riya.Sen@cafe.in" })).toBe("email");
    expect(passwordProblem("riya.sen", { email: "riya.sen@cafe.in" })).toBe("email");
  });
});

describe("email addresses", () => {
  it("tidies a good one", () => expect(cleanEmail("  Riya@Cafe.IN ")).toBe("riya@cafe.in"));
  it("refuses what can't be one", () => {
    for (const bad of ["", "riya", "riya@cafe", "ri ya@cafe.in", "a@b.in,c@d.in", "<x@y.in>", null, { a: 1 }, "x".repeat(200) + "@a.in"]) expect(cleanEmail(bad), String(bad)).toBe(null);
  });
});
