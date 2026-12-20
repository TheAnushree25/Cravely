import { describe, expect, it } from "vitest";
import { lineProblem, planLine } from "./cart";

const latte = { id: "latte", type: "food", available: true, price: 200, sizes: [{ name: "Small", price: 160 }, { name: "Large", price: 220 }] };
const mug = { id: "mug", type: "merch", available: true, price: 450, sizes: [], stockQty: 3 };
const has = (size, qty, milk = "") => ({ size, milk, qty });
const plan = (change) => () => planLine({ item: latte, bag: "food", lines: [], op: "add", line: {}, qty: 1, max: 10, ...change });

describe("putting something in a bag", () => {
  it("takes the first size when none was chosen, and adds to what is there", () => {
    expect(plan({ qty: 2 })()).toEqual({ size: "Small", milk: "", qty: 2 });
    expect(plan({ lines: [has("Small", 3)], qty: 2 })().qty).toBe(5);
    expect(plan({ lines: [has("Small", 3)], op: "set", qty: 2 })().qty).toBe(2);
  });
  it("keeps food out of the shop bag and shop goods out of the food bag", () => {
    expect(plan({ bag: "shop" })).toThrow(/food bag/i);
    expect(plan({ item: mug })).toThrow(/shop/i);
    expect(plan({ item: mug, bag: "shop", qty: 3 })().qty).toBe(3);
  });
  it("refuses a size or milk the item doesn't come in, rather than choosing another", () => {
    expect(plan({ line: { size: "Huge" } })).toThrow(/size/);
    expect(plan({ line: { size: "Small", milk: "Camel milk" } })).toThrow(/milk/);
  });
  it("counts every milk of a size towards the café's limit", () => {
    const lines = [has("Small", 6), has("Small", 3, "Oat milk"), has("Large", 9)];
    expect(plan({ lines, line: { size: "Small" }, qty: 1 })().qty).toBe(7);
    expect(plan({ lines, line: { size: "Small" }, qty: 2 })).toThrow(/at most 10/);
  });
  it("shares one shelf between all sizes of a shop item", () => {
    const shirt = { ...mug, sizes: [{ name: "M", price: 900 }, { name: "L", price: 900 }] };
    const lines = [has("M", 2)];
    expect(plan({ item: shirt, bag: "shop", lines, line: { size: "L" }, qty: 1 })().qty).toBe(1);
    expect(plan({ item: shirt, bag: "shop", lines, line: { size: "L" }, qty: 2 })).toThrow(/Only 3 left/);
    expect(plan({ item: { ...shirt, stockQty: 0 }, bag: "shop", line: { size: "L" } })).toThrow(/sold out/);
  });
  it("doesn't take what can't be ordered", () => {
    expect(plan({ item: undefined })).toThrow(/not available/);
    expect(plan({ item: { ...latte, available: false } })).toThrow(/not available/);
  });
});

describe("a line that was already in the bag", () => {
  const check = (item, line, { priced = { size: line.size, milk: line.milk }, bag = "food", wanted = line.qty } = {}) => lineProblem(item, line, priced, bag, wanted);
  it("is fine while nothing changed", () => {
    expect(check(latte, has("Small", 2))).toBeNull();
    expect(check({ ...mug, stockQty: null }, has("Regular", 20), { bag: "shop" })).toBeNull();
  });
  it("says what is wrong with it", () => {
    expect(check(undefined, has("Small", 1))).toBe("No longer on the menu");
    expect(check({ ...latte, available: false }, has("Small", 1))).toBe("Sold out");
    expect(check(latte, has("Huge", 1), { priced: { size: "Small" } })).toBe("Huge is no longer offered");
    expect(check(mug, has("Regular", 2), { bag: "shop", wanted: 4 })).toBe("Only 3 left");
  });
  it("points shop goods from before the split to their own bag", () => {
    expect(check(mug, has("Regular", 1))).toMatch(/own bag/);
  });
});
