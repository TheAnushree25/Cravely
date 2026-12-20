import { describe, expect, it } from "vitest";
import { bagKey, bagOf, bagOfKey, bagRefusal, inStock, mostOf, stockLeft, stockNote } from "./merch";

const tea = { type: "food", available: true, stockQty: null };
const mug = (stockQty, more) => ({ type: "merch", available: true, stockQty, ...more });

describe("the food bag and the shop bag", () => {
  it("opens the food bag for anything that isn't the shop", () => {
    expect(["shop", "food", undefined, null, "Shop", "../shop"].map(bagOf)).toEqual(["shop", "food", "food", "food", "food", "food"]);
  });
  it("keeps the two bags of one phone apart", () => {
    expect(bagKey("phone", "food")).not.toBe(bagKey("phone", "shop"));
    for (const bag of ["food", "shop"]) expect(bagOfKey(bagKey("phone", bag))).toBe(bag);
  });
  it("turns away what belongs in the other one and says where it goes", () => {
    expect(bagRefusal("food", tea)).toBeNull();
    expect(bagRefusal("shop", mug(3))).toBeNull();
    expect(bagRefusal("food", mug(3))).toMatch(/shop/i);
    expect(bagRefusal("shop", tea)).toMatch(/food bag/i);
  });
});

describe("what is left on the shelf", () => {
  it("tells none left from never counted", () => {
    expect([stockLeft(mug(0)), stockLeft(mug(null)), stockLeft(mug(-2))]).toEqual([0, null, 0]);
    expect([inStock(mug(0)), inStock(mug(null)), inStock(mug(4, { available: false }))]).toEqual([false, true, false]);
  });
  it("lets nobody take more than is there, or than the café allows", () => {
    expect([mostOf(mug(3), 10), mostOf(mug(40), 10), mostOf(mug(null), 10)]).toEqual([3, 10, 10]);
  });
  it("mentions the number only when it is nearly gone", () => {
    expect([stockNote(mug(0)), stockNote(mug(2)), stockNote(mug(30)), stockNote(mug(null))]).toEqual(["Sold out", "Only 2 left", "", ""]);
  });
});
