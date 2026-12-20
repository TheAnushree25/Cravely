import { describe, expect, it } from "vitest";
import { planReorder } from "./reorder";

const item = (id, more) => ({ id, name: id, type: "food", category: "hot", live: true, available: true, price: 200, sizes: [], tags: [], diet: [], img: "", ...more });
const line = (itemId, qty = 1, more) => ({ itemId, name: itemId, size: "Regular", milk: null, unit: 200, qty, ...more });
const plan = (lines, catalogue, more) => planReorder({ lines, catalogue, ...more });

describe("ordering the same again", () => {
  it("uses today's price and shows the old one", () => {
    expect(plan([line("latte", 2)], [item("latte", { price: 230 })])).toMatchObject([{ qty: 2, was: 200, now: 230, why: null, bag: "food" }]);
  });
  it("leaves out what can't be ordered, says why, and offers something of the same kind", () => {
    const menu = [item("latte", { available: false }), item("flat white"), item("cake", { category: "food" })];
    const [missed] = plan([line("latte")], menu);
    expect(missed).toMatchObject({ qty: 0, why: "Sold out right now" });
    expect(missed.swaps.map((s) => s.id)).toEqual(["flat white"]);
    expect(plan([line("latte")], [item("latte", { live: false })])[0].why).toBe("No longer on the menu");
    expect(plan([line("latte")], [item("latte", { listed: false, available: false })])[0].why).toBe("Not sold at this outlet");
    expect(plan([line("latte")], [])).toMatchObject([{ qty: 0, why: "No longer on the menu", swaps: [] }]);
  });
  it("never swaps a size or a milk for another one by itself", () => {
    const menu = [item("latte", { sizes: [{ name: "Small", price: 160 }] })];
    expect(plan([line("latte", 1, { size: "Large" })], menu)).toMatchObject([{ qty: 0, why: "Large is no longer offered" }]);
    expect(plan([line("latte", 1, { size: "Small", milk: "Pea milk" })], menu)).toMatchObject([{ qty: 0, why: "Pea milk is no longer offered" }]);
  });
  it("adds only what the shelf still holds, counting the bag and the line before", () => {
    const mug = item("mug", { type: "merch", stockQty: 5, sizes: [{ name: "S", price: 1 }, { name: "L", price: 2 }] });
    const inBags = [{ itemId: "mug", size: "S", qty: 1 }];
    expect(plan([line("mug", 3, { size: "S" }), line("mug", 3, { size: "L" })], [mug], { inBags })).toMatchObject([
      { qty: 3, bag: "shop", why: null }, { qty: 1, bag: "shop", why: "Only 1 left" },
    ]);
  });
  it("stays within the café's limit for one item", () => {
    const menu = [item("latte")];
    expect(plan([line("latte", 8)], menu, { limit: 5 })).toMatchObject([{ qty: 5, why: "You can order 5 at most" }]);
    expect(plan([line("latte", 2)], menu, { limit: 5, inBags: [{ itemId: "latte", size: "Regular", qty: 5 }] })).toMatchObject([{ qty: 0, swaps: [] }]);
  });
  it("doesn't give a spent reward a second time", () => {
    expect(plan([line("latte"), line("cookie", 1, { name: "Cookie (reward)", unit: 0 })], [item("latte"), item("cookie")]).map((l) => l.itemId)).toEqual(["latte"]);
  });
});
