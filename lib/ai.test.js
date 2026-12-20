import { describe, it, expect } from "vitest";
import { recommend, promptText, safeSentence, QUICK_PROMPTS } from "./ai.js";

const ITEMS = [
  { id: "1", name: "Matcha Latte", desc: "earthy green tea", tags: ["matcha"], price: 320, kcal: 150, caffeine: 70, veg: true },
  { id: "2", name: "Cold Brew", desc: "smooth coffee", tags: ["coffee"], price: 260, kcal: 20, caffeine: 200, veg: true },
  { id: "3", name: "Almond Croissant", desc: "buttery pastry", tags: ["bakery"], price: 240, kcal: 410, veg: true },
];

describe("recommend", () => {
  it("returns an intro string and capped picks", () => {
    const r = recommend("something light", ITEMS, 2);
    expect(typeof r.intro).toBe("string");
    expect(Array.isArray(r.picks)).toBe(true);
    expect(r.picks.length).toBeLessThanOrEqual(2);
  });
  it("each pick carries an item and a reason", () => {
    const r = recommend("matcha", ITEMS);
    for (const p of r.picks) {
      expect(p.item).toBeTruthy();
      expect(typeof p.why).toBe("string");
    }
  });
  it("is safe with no items", () => {
    expect(recommend("anything", []).picks).toEqual([]);
  });
});

describe("promptText", () => {
  it("resolves a known prompt id to its label", () => {
    const first = QUICK_PROMPTS[0];
    expect(promptText(first.id)).toBe(first.label);
  });
  it("echoes unknown ids", () => {
    expect(promptText("nope")).toBe("nope");
  });
});

describe("what the guide may say", () => {
  const dish = (id, more) => ({ id, name: id, price: 100, tags: [], diet: [], ingredients: [], veg: true, ...more });
  const ids = (r) => r.picks.map((p) => p.item.id);
  it("offers for a diet only what the café has marked", () => {
    const menu = [dish("salad", { ingredients: ["lettuce"] }), dish("soup", { diet: ["vegan"] })];
    expect(ids(recommend("something vegan", menu))).toEqual(["soup"]);
    const none = recommend("is there anything jain", menu);
    expect(none.picks).toEqual([]);
    expect(none.intro).toMatch(/marked jain/);
  });
  it("makes no promise about allergies", () => {
    const answer = recommend("I have a nut allergy, what is safe?", [dish("cake", { ingredients: ["flour"] })]);
    expect(answer.picks).toEqual([]);
    expect(answer.intro).toMatch(/ask the team/i);
  });
  it("never offers what can't be ordered, or shop goods", () => {
    expect(ids(recommend("cocoa", [dish("cocoa", { available: false }), dish("cocoa mug", { type: "merch" })]))).toEqual([]);
  });
  it("gives numbers only where the café has filled them in", () => {
    const { picks } = recommend("low caffeine please", [dish("tea", { caffeine: 30 }), dish("coffee", { caffeine: 0 })]);
    expect(picks.map((p) => [p.item.id, p.why])).toEqual([["tea", "30 mg caffeine"]]);
  });
  it("shows a provider's sentence only when it claims nothing", () => {
    expect(safeSentence("A bright one for a slow morning.")).toBe("A bright one for a slow morning.");
    for (const claim of ["This one is vegan.", "Only 90 kcal!", "Safe for nut allergies", "See http://x.y"]) expect(safeSentence(claim)).toBeNull();
  });
});
