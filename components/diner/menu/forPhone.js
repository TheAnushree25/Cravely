import { clock, friendlyDay } from "@/modules/shared/time";

function backWords(at) {
  const day = friendlyDay(at);
  return day === "Today" ? `Back at ${clock(at)}` : `Back ${day === "Tomorrow" ? "tomorrow" : day}`;
}

// What a guest's phone needs to draw, find and add an item, and nothing else of the café's.
export const forPhone = (i) => ({
  id: i.id, type: i.type, name: i.name, desc: i.desc, img: i.img, veg: i.veg, signature: i.signature, diet: i.diet, tags: i.tags, ingredients: i.ingredients,
  category: i.category, categoryKey: i.categoryKey, categoryLabel: i.categoryLabel, price: i.price, sizes: i.sizes, stockQty: i.stockQty,
  available: i.available, paused: !!i.paused, back: i.backAt ? backWords(i.backAt) : "",
});
