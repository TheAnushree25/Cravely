// Shop goods (beans, mugs, shirts) wait in a bag of their own that is always collected at
// the counter, whatever table the phone is sitting at. The food bag is never touched.
export const isMerch = (item) => item?.type === "merch";
export const bagOf = (value) => (value === "shop" ? "shop" : "food");
export const bagFor = (item) => (isMerch(item) ? "shop" : "food");

// Device keys never contain a dot, so the ending tells the two bags of one phone apart.
const SHOP = ".shop";
export const bagKey = (deviceKey, bag) => (bag === "shop" ? deviceKey + SHOP : deviceKey);
export const bagOfKey = (key) => (String(key).endsWith(SHOP) ? "shop" : "food");

export function bagRefusal(bag, item) {
  if (bagFor(item) === bag) return null;
  return bag === "shop"
    ? "Food and drinks go in your food bag, not the shop bag."
    : "Shop items have their own bag. Open the shop to add this one.";
}

// null = the café doesn't count this one.
export const stockLeft = (item) => (isMerch(item) && item.stockQty != null ? Math.max(0, item.stockQty) : null);

// The most of one item that fits in a bag: the café's limit, or what is on the shelf.
export function mostOf(item, limit) {
  const left = stockLeft(item);
  return left === null ? limit : Math.min(limit, left);
}

export const inStock = (item) => item.available !== false && stockLeft(item) !== 0;

export function stockNote(item) {
  if (!inStock(item)) return "Sold out";
  const left = stockLeft(item);
  return left !== null && left <= 5 ? `Only ${left} left` : "";
}
