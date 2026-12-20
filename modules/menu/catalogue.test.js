import { describe, expect, it } from "vitest";
import { branchCatalogue, forGuests } from "./catalogue";

const latte = {
  id: "latte", name: "Latte", categoryId: "hot", category: { key: "hot", label: "Hot coffee" }, price: 200, pricePaise: 20000, live: true, type: "food", stockQty: null,
  sizes: '[{"name":"Small","price":160},{"name":"Regular","price":200}]', ingredients: '["Milk"]', allergens: "[]", tags: "[]", diet: "[]", rating: 4.5, reviews: 0,
};
const here = (row) => ({ ...latte, branchItems: [{ available: true, listed: true, backAt: null, priceOverride: null, updatedBy: "u1", ...row }] });
const menu = (items, options) => branchCatalogue({ tenantId: "t", branchId: "b", db: { item: { findMany: async () => items } }, ...options });
const soon = () => new Date(Date.now() + 60_000), past = () => new Date(Date.now() - 60_000);

describe("the menu of one outlet", () => {
  it("moves every size along with the outlet's own price, in rupees and paise", async () => {
    const [item] = await menu([here({ priceOverride: 230 })]);
    expect(item).toMatchObject({ price: 230, pricePaise: 23000, _basePrice: 200, priceOverride: 230, available: true });
    expect(item.sizes).toEqual([{ name: "Small", price: 190 }, { name: "Regular", price: 230 }]);
  });
  it("leaves out what this outlet doesn't sell, and nobody can order it", async () => {
    expect(await menu([here({ listed: false })])).toEqual([]);
    expect(await menu([here({ listed: false })], { includeHidden: true })).toMatchObject([{ listed: false, available: false }]);
    expect(await menu([{ ...latte, live: false }], { includeHidden: true })).toMatchObject([{ live: false, available: false }]);
  });
  it("sells an item again from its return time on", async () => {
    const back = soon();
    expect(await menu([here({ available: false, backAt: back })])).toMatchObject([{ available: false, soldOut: true, backAt: back }]);
    expect(await menu([here({ available: false, backAt: past() })])).toMatchObject([{ available: true, soldOut: false, backAt: null }]);
  });
  it("stops selling a shop item at its last piece, but not one nobody counts", async () => {
    const mug = { ...latte, type: "merch" };
    const [gone, uncounted] = await menu([{ ...mug, stockQty: 0 }, { ...mug, stockQty: null }]);
    expect([gone.available, uncounted.available]).toEqual([false, true]);
  });
  it("shows no rating nobody gave, and not who changed an item", async () => {
    const [item] = await menu([here({})]);
    expect(item.rating).toBe(0);
    expect(JSON.stringify(item)).not.toContain("u1");
    expect((await menu([{ ...latte, reviews: 3 }]))[0].rating).toBe(4.5);
  });
  it("is only for reading while the outlet takes no orders", async () => {
    const items = await menu([latte]);
    expect(forGuests({ status: "paused" }, items)).toMatchObject([{ available: false, paused: true }]);
    expect(forGuests({ status: "open" }, items)).toEqual(items);
  });
});
