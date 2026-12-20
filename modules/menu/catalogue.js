import { prisma, parseItem } from "@/lib/db";
import { branchState } from "@/modules/branches/rules";
import { isListed, isSoldOut, outOfStock } from "./rules";

// The menu of one outlet, with its own prices. The storefront, the bag, quotes and the till all
// read it here, so an item that is hidden, not sold at this outlet or sold out is the same
// everywhere. `includeHidden` adds what guests can't see; it is never `available`.
export async function branchCatalogue({ tenantId, branchId, itemId, includeHidden = false, db = prisma }) {
  const items = await db.item.findMany({
    where: { tenantId, ...(itemId ? { id: itemId } : {}), ...(includeHidden ? {} : { live: true }) },
    include: { category: true, ...(branchId ? { branchItems: { where: { branchId } } } : {}) },
    orderBy: [{ sort: "asc" }, { name: "asc" }],
  });
  const now = new Date();
  return items.map(({ branchItems, ...item }) => {
    const here = branchItems?.[0];
    const parsed = parseItem(item);
    const price = here?.priceOverride ?? item.price;
    const soldOut = isSoldOut(here, now), listed = isListed(here);
    return {
      ...parsed,
      price, pricePaise: price * 100,
      sizes: (parsed.sizes || []).map((s) => ({ ...s, price: Math.max(0, Number(s.price) + price - item.price) })),
      rating: item.reviews ? item.rating : 0, // nobody has rated it, so there is nothing to show
      priceOverride: here?.priceOverride ?? null,
      _basePrice: item.price,
      available: item.live && listed && !soldOut && !outOfStock(item),
      listed, soldOut,
      backAt: soldOut ? here.backAt : null,
    };
  }).filter((item) => includeHidden || item.listed);
}

// What guests get to see: while the outlet takes no orders, the menu is only for reading.
export const forGuests = (branch, items) =>
  branch && !branchState(branch).accepting ? items.map((item) => ({ ...item, available: false, paused: true })) : items;
