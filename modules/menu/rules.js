// The rules of the menu that the screens and the server share. No database in here.
import { classifyDiet, MANAGED_DIET_TAGS } from "@/lib/foodIntel";
import { imageFor } from "@/lib/foodImages";
import { AppError, text, wholeNumber } from "@/modules/shared/errors";
import { parseList } from "@/modules/shared/json";

export const MAX = { name: 80, category: 40, size: 30, desc: 300, line: 160, address: 500, word: 40, words: 20, sizes: 8, price: 100_000, stock: 100_000, prep: 240 };
export const NUTRITION = [["kcal", "Calories (kcal)", 5000], ["caffeine", "Caffeine (mg)", 2000], ["protein", "Protein (g)", 500], ["sugar", "Sugar (g)", 500]];

export const refuse = (message, status = 400) => { throw new AppError(message, status); };

// One line of text, without the double spaces that come with pasting.
export const line = (value, max) => text(String(value ?? "").replace(/\s+/g, " "), max);

// " Café  LATTE" and "café latte" are the same dish.
export const sameName = (value) => line(value, 200).normalize("NFKC").toLowerCase();

// "milk, sugar" or ["milk", "sugar"], without empty or repeated words.
export function words(value) {
  const list = Array.isArray(value) ? value.filter((w) => typeof w === "string") : String(value ?? "").split(/[,\n]/);
  const seen = new Set();
  return list.map((w) => line(w, MAX.word)).filter((w) => w && !seen.has(sameName(w)) && seen.add(sameName(w))).slice(0, MAX.words);
}

// Pictures and links may point at a page of the storefront or at an https address. Read the
// way a browser reads them, so "/x/../admin" can't pass for a page guests may open.
const HERE = "https://here.invalid";
export function cleanAddress(value) {
  const typed = text(value, 1000);
  if (typed.length > MAX.address || !/^(\/|https:\/\/)/i.test(typed)) return null;
  let url;
  try { url = new URL(typed, HERE); } catch { return null; }
  if (typed.startsWith("/")) return url.origin !== HERE || /^\/(api|admin|super)(\/|$)/i.test(url.pathname) ? null : url.pathname + url.search + url.hash;
  return url.username || url.password ? null : url.href;
}

// Before pictures had addresses they were stored inside the row. Those stay until somebody changes them.
export const pictureOr = (value, was) =>
  was && value === was ? was : cleanAddress(value) || refuse("The picture needs an address that starts with https://.");

/* ---------------------------------- items ---------------------------------- */

const empty = (value) => value === "" || value === null || value === undefined;
const number = (value, label, max) =>
  empty(value) ? 0 : wholeNumber(value, { max }) ?? refuse(`${label} has to be a whole number from 0 to ${max}.`);

export const priceOf = (value, message = "Enter the price in whole rupees, from ₹1 to ₹1,00,000.") =>
  wholeNumber(value, { min: 1, max: MAX.price }) ?? refuse(message);

// A size is stored with its own full price. The editor works with the difference to the
// item's price, so one new price moves every size along.
function cleanSizes(list, price) {
  const sizes = (Array.isArray(list) ? list : []).map((s) => {
    const name = line(s?.name, MAX.size) || refuse("Give every size a name.");
    const extra = empty(s.extra) ? 0 : wholeNumber(s.extra, { min: 1 - price, max: MAX.price - price });
    return { name, price: price + (extra ?? refuse(`Check the price difference of ${name}.`)) };
  });
  if (!sizes.length) return [{ name: "Regular", price }];
  if (sizes.length > MAX.sizes) refuse(`An item can have up to ${MAX.sizes} sizes.`);
  if (new Set(sizes.map((s) => sameName(s.name))).size < sizes.length) refuse("Two sizes have the same name.");
  if (!sizes.some((s) => s.price === price)) refuse("One size has to cost the item's own price. Leave its difference empty.");
  return sizes;
}

// Our own diet words come from the ingredients and numbers. Only the others (vrat, halal)
// are the owner's to set.
export const ownDiet = (diet) => words(diet).map((t) => t.toLowerCase()).filter((t) => !MANAGED_DIET_TAGS.includes(t));
export const dietOf = (item, category) => (item.type === "merch" ? [] : classifyDiet({ ...item, diet: ownDiet(item.diet), categoryLabel: category }));

// A sugar of 0 is stored for "none" and for "never filled in" alike. Only an item that already
// has the low-sugar mark is known to have none, so an empty field never turns into a health claim.
export const sugarOf = (item) => item.sugar || (parseList(item.diet).includes("low-sugar") ? 0 : null);

// A stored item as the editor shows it. Null = nobody has filled it in.
export function itemForm(item) {
  const { name, categoryId, price, img, desc, veg, signature, origin, aiTip, type, stockQty, prepMins, live } = item;
  return {
    name, categoryId, price, img, desc, veg, signature, origin, aiTip, type, stockQty, prepMins, live,
    kcal: item.kcal || null, caffeine: item.caffeine || null, protein: item.protein || null, sugar: sugarOf(item),
    ingredients: parseList(item.ingredients), allergens: parseList(item.allergens), tags: parseList(item.tags), diet: ownDiet(parseList(item.diet)),
    sizes: parseList(item.sizes).map((s) => ({ name: s.name, extra: Number(s.price) - price })),
  };
}

// The editor's form as the columns to store. `was` is the stored item when there is one.
export function cleanItem(form, { category, was = null }) {
  const name = line(form.name, MAX.name) || refuse("Give the item a name.");
  const price = priceOf(form.price);
  const type = form.type === "merch" ? "merch" : "food";
  const facts = {
    type, veg: form.veg !== false, ingredients: words(form.ingredients), diet: form.diet,
    ...Object.fromEntries(NUTRITION.map(([key, label, max]) => [key, number(form[key], label, max)])),
  };
  const prep = number(form.prepMins, "Minutes to make", MAX.prep);
  const { ingredients, diet, ...columns } = facts;
  return {
    name, price, pricePaise: price * 100, categoryId: category.id, ...columns,
    img: text(form.img, 1) ? pictureOr(form.img, was?.img) : imageFor(name, category.label),
    desc: text(form.desc, MAX.desc), origin: line(form.origin, MAX.line), aiTip: line(form.aiTip, MAX.line),
    signature: form.signature === true, live: form.live !== false, prepMins: prep || null,
    ingredients: JSON.stringify(ingredients), allergens: JSON.stringify(words(form.allergens)), tags: JSON.stringify(words(form.tags)),
    diet: JSON.stringify(dietOf({ ...facts, sugar: empty(form.sugar) ? null : facts.sugar }, category.label)), sizes: JSON.stringify(cleanSizes(form.sizes, price)),
  };
}

// How many pieces are left after saving. `seen` is the number the owner was looking at: what
// the till sold in the meantime still counts.
export function stockAfter({ typed, seen, now }) {
  if (empty(typed)) return null;
  const wanted = wholeNumber(typed, { max: MAX.stock }) ?? refuse(`Pieces in stock has to be a whole number from 0 to ${MAX.stock}.`);
  return Number.isInteger(seen) && Number.isInteger(now) ? Math.max(0, now + wanted - seen) : wanted;
}

/* ------------------------------- at an outlet ------------------------------- */

// Sold out at an outlet, unless its return time has passed. An item without a row there is
// sold at the normal price.
export const isSoldOut = (row, now = new Date()) => !!row && !row.available && !(row.backAt && new Date(row.backAt) <= now);
export const isListed = (row) => row?.listed !== false;
export const outOfStock = (item) => item.type === "merch" && item.stockQty === 0;

// The one state a list shows. `rows` = this item's rows at the outlets in question, of which there are `outlets`.
export function itemState(item, rows, outlets, now = new Date()) {
  if (!item.live) return { tone: "calm", label: "Hidden" };
  if (outOfStock(item)) return { tone: "warn", label: "Out of stock" };
  const sellers = outlets - rows.filter((r) => !isListed(r)).length;
  if (sellers <= 0) return { tone: "calm", label: "Not sold" };
  const out = rows.filter((r) => isListed(r) && isSoldOut(r, now)).length;
  if (!out) return { tone: "good", label: "On sale" };
  return { tone: "warn", label: out < sellers ? `Sold out at ${out} of ${sellers}` : "Sold out" };
}

// How long an item is sold out, in the order of the list on screen.
export const BACK = [["hold", "Until I turn it back on"], ["1h", "For 1 hour"], ["2h", "For 2 hours"], ["today", "For the rest of the day"], ["tomorrow", "Until tomorrow's opening"]];
