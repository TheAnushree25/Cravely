import { describe, expect, it } from "vitest";
import { checkColour, checkLogo, contrastWithWhite, fontFamily, fontName, SLOTS, themeOf } from "./variants";

const usual = { hero: "colour", itemCard: "row", receiptFooter: "thanks", emptyMenu: "plain" };

describe("looks", () => {
  it("uses the usual look for anything missing, damaged or unknown", () => {
    for (const stored of [undefined, null, "", "{", "[]", "7", '"photo"', "{}", '{"hero":"<script>alert(1)</script>"}', '{"hero":"constructor","itemCard":"__proto__","emptyMenu":["logo"],"receiptFooter":{"thanks":1}}']) {
      expect(themeOf(stored)).toEqual(usual);
    }
  });
  it("keeps the looks that exist and drops everything else", () => {
    expect(themeOf('{"hero":"photo","itemCard":"text","html":"<b>","logo":"/x.png"}')).toEqual({ ...usual, hero: "photo", itemCard: "text" });
  });
  it("accepts every look it offers", () => {
    for (const [slot, { looks }] of Object.entries(SLOTS)) for (const look of Object.keys(looks)) expect(themeOf({ [slot]: look })[slot]).toBe(look);
  });
  it("knows its fonts and falls back for the rest", () => {
    expect(fontName("Fraunces")).toBe("Fraunces");
    for (const font of ["Poppins", "toString", "", null, "x;} body{display:none"]) expect(fontFamily(font)).toBe(fontFamily("Inter"));
  });
});

describe("colours", () => {
  it("measures how well white reads", () => {
    expect(contrastWithWhite("#000000")).toBeCloseTo(21, 1);
    expect(contrastWithWhite("#ffffff")).toBeCloseTo(1, 1);
    expect(contrastWithWhite("#767676")).toBeCloseTo(4.54, 1);
  });
  it("takes dark enough colours only", () => {
    expect(checkColour(" #761631 ")).toEqual({ ok: true, value: "#761631" });
    expect(checkColour("#0B5FFF")).toEqual({ ok: true, value: "#0b5fff" });
    expect(checkColour("#f7ebb1").error).toMatch(/darker/);
    for (const bad of ["red", "#fff", "#12345g", "#761631;color:red", "rgb(0,0,0)", "", null]) expect(checkColour(bad).error).toMatch(/written like/);
  });
});

describe("logo", () => {
  it("takes a picture on the web or in the app", () => {
    expect(checkLogo("")).toEqual({ ok: true, value: "" });
    expect(checkLogo("/brand/cravely-mark.svg")).toEqual({ ok: true, value: "/brand/cravely-mark.svg" });
    expect(checkLogo(" https://cdn.example.com/logo.png?v=2 ")).toEqual({ ok: true, value: "https://cdn.example.com/logo.png?v=2" });
  });
  it("refuses every other kind of address", () => {
    const bad = ["javascript:alert(1)", "data:image/svg+xml,<svg/>", "http://example.com/a.png", "//example.com/a.png", "/\\example.com/a.png", "/../secret.png", "/api/brand", "https://me:pw@example.com/a.png", "https://localhost/a.png", "logo.png", `https://example.com/${"a".repeat(300)}`];
    for (const address of bad) expect(checkLogo(address).ok).toBe(false);
  });
});
