import { describe, expect, it } from "vitest";
import { madeUp } from "./copy";
import { cleanAddress, cleanItem, itemForm, itemState, stockAfter } from "./rules";

const category = { id: "hot", label: "Hot coffee" };
const clean = (form) => cleanItem({ name: "Latte", price: "200", ...form }, { category });

describe("addresses of pictures and links", () => {
  it("allows https and pages guests may open, nothing else", () => {
    expect(cleanAddress(" https://cdn.example.in/a b.jpg ")).toBe("https://cdn.example.in/a%20b.jpg");
    expect(cleanAddress("/shop?x=1#top")).toBe("/shop?x=1#top");
    for (const bad of ["http://a.in/x.jpg", "//evil.in/x.jpg", "/\\evil.in", "javascript:alert(1)", "data:image/png;base64,AA", "https://me:pw@a.in/", "/menu/../admin", "/api/auth/signout", "shop", ""]) {
      expect(cleanAddress(bad), bad).toBeNull();
    }
  });
});

describe("an item as it is stored", () => {
  it("keeps rupees and paise in step and starts without a rating", () => {
    const item = clean({ sizes: [{ name: "Small", extra: "-40" }, { name: "Regular", extra: "" }], rating: 5, tenantId: "other" });
    expect(item).toMatchObject({ price: 200, pricePaise: 20000, categoryId: "hot" });
    expect(JSON.parse(item.sizes)).toEqual([{ name: "Small", price: 160 }, { name: "Regular", price: 200 }]);
    expect(Object.keys(item)).not.toEqual(expect.arrayContaining(["rating"]));
    expect(item.tenantId).toBeUndefined();
  });
  it("survives being opened and saved without a change", () => {
    const item = clean({ sizes: [{ name: "Small", extra: "-40" }, { name: "Regular" }], ingredients: "Milk, milk, Espresso", diet: ["vrat", "vegan"], kcal: "190", prepMins: "4" });
    expect(cleanItem(itemForm(item), { category, was: item })).toEqual(item);
    expect([JSON.parse(item.ingredients), JSON.parse(item.diet)]).toEqual([["Milk", "Espresso"], ["eggless", "jain", "vrat"]]); // "vegan" isn't the owner's to claim
  });
  it("only calls an item low in sugar when somebody filled the sugar in", () => {
    const marks = (form) => JSON.parse(clean({ kcal: "90", ...form }).diet);
    expect([marks({}), marks({ sugar: "0" })]).toEqual([[], ["diabetic-friendly", "low-sugar"]]);
    const black = clean({ kcal: "5", sugar: "0" }), unknown = clean({ kcal: "5" });
    expect([itemForm(black).sugar, itemForm(unknown).sugar]).toEqual([0, null]); // both are stored as 0
  });
  it("refuses prices and sizes nobody could charge", () => {
    for (const price of ["", "0", "-1", "99.5", "100001", "abc", null]) expect(() => clean({ price }), String(price)).toThrow(/whole rupees/);
    expect(() => clean({ sizes: [{ name: "Small", extra: "-200" }, { name: "Regular" }] })).toThrow(/Small/);
    expect(() => clean({ sizes: [{ name: "Small", extra: "-20" }] })).toThrow(/item's own price/);
    expect(() => clean({ sizes: [{ name: "Regular" }, { name: " regular " }] })).toThrow(/same name/);
  });
  it("counts what the till sold while the owner was typing", () => {
    expect(stockAfter({ typed: "12", seen: 10, now: 7 })).toBe(9); // two more came in, three were sold
    expect(stockAfter({ typed: "0", seen: 10, now: 7 })).toBe(0);
    expect(stockAfter({ typed: "", seen: 10, now: 7 })).toBeNull();
    expect(stockAfter({ typed: "5", seen: null, now: null })).toBe(5);
  });
  it("names one state for an item in all its outlets", () => {
    const item = { live: true, type: "food" }, out = { listed: true, available: false }, off = { listed: false, available: true };
    const label = (rows, over) => itemState({ ...item, ...over }, rows, 3).label;
    expect([label([]), label([out]), label([out, out, out]), label([off, out, out]), label([off, off, off]), label([out], { live: false })])
      .toEqual(["On sale", "Sold out at 1 of 3", "Sold out", "Sold out", "Not sold", "Hidden"]);
  });
});

describe("suggested descriptions", () => {
  const facts = JSON.stringify({ name: "Café Latte", ingredients: ["Espresso", "Milk"], now: "" });
  it("may only use what the owner has told us", () => {
    expect(madeUp("Smooth espresso with warm, milky foam.", facts)).toEqual([]);
    expect(madeUp("A healthy, vegan latte with almond and honey.", facts)).toEqual(["healthy", "vegan", "almond", "honey"]);
  });
});
