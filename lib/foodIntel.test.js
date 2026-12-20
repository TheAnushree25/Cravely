import { describe, it, expect } from "vitest";
import { classifyDiet, lighterSwap, matchesSearch, pairSuggestions, substitutesFor } from "./foodIntel.js";

const base = { veg: true, sugar: 20, protein: 2, kcal: 300, categoryLabel: "Hot Coffee" };

describe("classifyDiet", () => {
  it("tags eggless + jain for a veg item with safe ingredients", () => {
    const t = classifyDiet({ ...base, ingredients: ["espresso", "water"] });
    expect(t).toContain("eggless");
    expect(t).toContain("jain");
  });
  it("blocks jain when onion/garlic/root veg present", () => {
    const t = classifyDiet({ ...base, ingredients: ["potato", "spices"] });
    expect(t).not.toContain("jain");
  });
  it("vegan only when no dairy/egg/honey", () => {
    expect(classifyDiet({ ...base, ingredients: ["dairy milk", "espresso"] })).not.toContain("vegan");
    expect(classifyDiet({ ...base, ingredients: ["soy", "espresso"] })).toContain("vegan");
  });
  it("treats plant milks as vegan (not dairy)", () => {
    expect(classifyDiet({ ...base, ingredients: ["oat milk", "espresso"] })).toContain("vegan");
    expect(classifyDiet({ ...base, ingredients: ["almond milk", "matcha"] })).toContain("vegan");
  });
  it("never auto-tags for non-veg", () => {
    const t = classifyDiet({ ...base, veg: false, ingredients: ["chicken"] });
    expect(t).not.toContain("eggless");
    expect(t).not.toContain("jain");
  });
  it("diabetic-friendly needs low sugar and non-dessert category", () => {
    expect(classifyDiet({ ...base, sugar: 4, ingredients: ["espresso"] })).toContain("diabetic-friendly");
    expect(classifyDiet({ ...base, sugar: 4, categoryLabel: "Desserts", ingredients: ["flour"] })).not.toContain("diabetic-friendly");
  });
  it("preserves owner-set cultural tags, never infers them", () => {
    expect(classifyDiet({ ...base, diet: ["halal-safe"], ingredients: ["espresso"] })).toContain("halal-safe");
    expect(classifyDiet({ ...base, ingredients: ["espresso"] })).not.toContain("halal-safe");
  });
  it("preserves ANY unmanaged owner tag on re-run, not just cultural ones", () => {
    // a made-up custom tag survives; managed tags are recomputed
    const out = classifyDiet({ ...base, diet: ["chefs-special", "vegan"], ingredients: ["soy", "espresso"] });
    expect(out).toContain("chefs-special");
    expect(out).toContain("vegan"); // re-derived
  });
  it("does NOT tag vegan/eggless when hidden egg (mayonnaise) is present", () => {
    const t = classifyDiet({ ...base, ingredients: ["bread", "mayonnaise", "lettuce"] });
    expect(t).not.toContain("vegan");
    expect(t).not.toContain("eggless");
    expect(t).not.toContain("jain");
  });
  it("does NOT tag vegan when hidden animal (gelatin) is present", () => {
    const t = classifyDiet({ ...base, categoryLabel: "Desserts", sugar: 20, ingredients: ["cream", "gelatin", "sugar"] });
    expect(t).not.toContain("vegan");
  });
  it("does NOT tag vegan when whey/casein/lactose present", () => {
    expect(classifyDiet({ ...base, ingredients: ["protein", "whey", "water"] })).not.toContain("vegan");
    expect(classifyDiet({ ...base, ingredients: ["lactose", "water"] })).not.toContain("vegan");
  });
  it("honey excludes both vegan AND jain", () => {
    const t = classifyDiet({ ...base, ingredients: ["honey", "flour", "water"] });
    expect(t).not.toContain("vegan");
    expect(t).not.toContain("jain");
  });
  it("carmine/gelatin/etc are treated as meat (no inference tags)", () => {
    const t = classifyDiet({ ...base, categoryLabel: "Desserts", sugar: 20, ingredients: ["sugar", "carmine"] });
    expect(t).not.toContain("vegan");
    expect(t).not.toContain("jain");
  });
  it("claims NO inference tag without ingredient evidence (empty list)", () => {
    const t = classifyDiet({ ...base, ingredients: [] });
    expect(t).not.toContain("eggless");
    expect(t).not.toContain("vegan");
    expect(t).not.toContain("jain");
  });
});

describe("lighterSwap", () => {
  const menu = [
    { id: "a", category: "c1", sugar: 30, kcal: 300 },
    { id: "b", category: "c1", sugar: 5, kcal: 120, live: true },
    { id: "c", category: "c2", sugar: 1, kcal: 50 },
  ];
  it("suggests a same-category item with ≤half the sugar", () => {
    expect(lighterSwap(menu[0], menu)?.id).toBe("b");
  });
  it("stays quiet for already-light items", () => {
    expect(lighterSwap(menu[1], menu)).toBeNull();
  });
});

describe("pairSuggestions", () => {
  const items = [
    { id: "latte", categoryKey: "hot", categoryLabel: "Hot Coffee", name: "Latte", rating: 4.5, price: 300, live: true },
    { id: "croissant", categoryKey: "food", categoryLabel: "Food", name: "Croissant", rating: 4.6, price: 180, live: true },
    { id: "tee", categoryKey: "merch", name: "Tee", type: "merch", rating: 5, price: 500, live: true },
  ];
  it("suggests food for a drink-only cart, never merch or in-cart items", () => {
    const s = pairSuggestions([{ id: "latte" }], items);
    expect(s[0].id).toBe("croissant");
    expect(s.find((i) => i.id === "tee")).toBeUndefined();
    expect(s.find((i) => i.id === "latte")).toBeUndefined();
  });
  it("empty cart → no suggestions", () => {
    expect(pairSuggestions([], items)).toEqual([]);
  });
});

describe("suggestions in place of something", () => {
  const of = (id, more) => ({ id, name: id, category: "c1", price: 200, sugar: 4, kcal: 90, veg: true, diet: [], ...more });
  it("keeps the diet of the item it replaces", () => {
    const jain = of("a", { diet: ["jain"], sugar: 30, kcal: 300 });
    const menu = [jain, of("b"), of("c", { diet: ["jain"] }), of("d", { veg: false, diet: ["jain"] })];
    expect(substitutesFor(jain, menu).map((i) => i.id)).toEqual(["c"]);
    expect(lighterSwap(jain, menu).id).toBe("c");
  });
  it("never offers what is sold out, hidden or from the shop", () => {
    const menu = [of("b", { available: false }), of("c", { live: false }), of("d", { type: "merch" })];
    expect(substitutesFor(of("a"), menu)).toEqual([]);
  });
  it("doesn't call an item light when its nutrition was never filled in", () => {
    expect(lighterSwap(of("a", { sugar: 30, kcal: 300 }), [of("b", { sugar: 0, kcal: 0, protein: 0 })])).toBeNull();
  });
});

describe("searching the menu", () => {
  const item = { name: "Café Crème", desc: "Steamed milk", tags: ["hot"], ingredients: ["Espresso"], categoryLabel: "Hot coffee" };
  it("finds the start of every typed word, with or without accents", () => {
    expect(["cafe", "creme hot", "espr", ""].map((q) => matchesSearch(item, q))).toEqual([true, true, true, true]);
    expect(["tea", "cafe tea"].map((q) => matchesSearch(item, q))).toEqual([false, false]); // not inside "steamed"
  });
});
