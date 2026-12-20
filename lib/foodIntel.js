// Food intelligence — pure, rule-based helpers (no LLM required, LLM can refine).
// Classification is conservative: we only auto-tag what ingredients can prove.
// Culturally sensitive tags (halal-safe, vrat) are OWNER-SET only, never inferred.

const has = (ings, words) => {
  const hay = ings.map((s) => String(s).toLowerCase());
  return words.some((w) => hay.some((h) => h.includes(w)));
};

// Plant milks are vegan but contain the substring "milk" — strip them before the
// dairy check so an oat/almond-milk drink isn't misread as dairy (a false NEGATIVE
// for vegan, i.e. safe, but it needlessly hides the badge on common café drinks).
const PLANT_MILK = ["oat milk", "almond milk", "soy milk", "soya milk", "coconut milk",
  "cashew milk", "rice milk", "macadamia milk", "plant milk", "plant-based milk"];
const stripPlantMilk = (ings) =>
  ings.map((i) => { let s = String(i).toLowerCase(); for (const pm of PLANT_MILK) s = s.split(pm).join(" "); return s; });

// Word lists err on the side of NOT tagging — a false "vegan/jain" badge is worse
// than a missing one, because diners filter on these for religious/dietary reasons.
// Hidden animal derivatives are included: mayonnaise/aioli (egg), whey/casein/
// gelatin (dairy/animal), fish sauce/anchovy/lard (meat).
const EGG = ["egg", "mayonnaise", "mayo", "aioli", "meringue", "albumen"];
const DAIRY = ["milk", "butter", "cheese", "cream", "ghee", "paneer", "curd", "yogurt", "yoghurt",
  "mawa", "khoya", "whey", "casein", "lactose", "custard", "kheer", "condensed", "malai", "buttermilk"];
const MEAT = ["chicken", "mutton", "fish", "prawn", "meat", "bacon", "ham", "pepperoni", "gelatin", "gelatine",
  "fish sauce", "anchovy", "lard", "suet", "oyster", "shrimp", "beef", "pork", "sausage", "keema", "rennet",
  "carmine", "cochineal", "isinglass", "shellac"];
const HONEY = ["honey"];
const ALLIUM_ROOT = ["onion", "garlic", "potato", "carrot", "beetroot", "radish", "ginger",
  "leek", "shallot", "spring onion", "scallion"]; // jain-excluded
const SWEET_CATS = ["dessert", "bake", "cake", "pastry", "sweet"];

// Tags the classifier OWNS (derived from ingredients/numbers). Anything else in an
// item's diet array (halal-safe, vrat, custom owner tags) is preserved on re-run.
export const MANAGED_DIET_TAGS = ["eggless", "vegan", "jain", "diabetic-friendly", "low-sugar", "high-protein"];

// Nutrition that was never filled in is stored as zeros, so all zeros means "not given".
export const nutritionKnown = (item) => ["kcal", "sugar", "protein"].some((k) => Number(item?.[k]) > 0);

// Auto-derivable tags from ingredients + numbers. Returns a sorted string array.
export function classifyDiet(item) {
  const ings = Array.isArray(item.ingredients) ? item.ingredients : [];
  // Preserve every tag the classifier does not manage (owner-set / cultural / custom).
  const tags = new Set(Array.isArray(item.diet) ? item.diet.filter((t) => !MANAGED_DIET_TAGS.includes(t)) : []);

  const nonMilk = stripPlantMilk(ings); // for the dairy test only — plant milks removed
  const meaty = !item.veg || has(ings, MEAT);
  if (!meaty) {
    // All inference tags require ingredient evidence — never claim eggless/vegan/jain
    // for an item with no ingredients listed (it might contain the excluded thing).
    if (!has(ings, EGG) && ings.length > 0) tags.add("eggless");
    if (!has(ings, EGG) && !has(nonMilk, DAIRY) && !has(ings, HONEY) && ings.length > 0) tags.add("vegan");
    // Strict Jains avoid honey too — the vegan branch already guards it; mirror it here.
    if (!has(ings, ALLIUM_ROOT) && !has(ings, EGG) && !has(ings, HONEY) && ings.length > 0) tags.add("jain");
  }
  // Diabetic-friendly: measurably low sugar and not a dessert-family item.
  const cat = String(item.categoryLabel || item.categoryKey || "").toLowerCase();
  const sugar = nutritionKnown(item) ? item.sugar ?? 99 : 99;
  if (sugar <= 8 && !SWEET_CATS.some((w) => cat.includes(w))) tags.add("diabetic-friendly");
  if (sugar <= 5) tags.add("low-sugar");
  if ((item.protein ?? 0) >= 15) tags.add("high-protein");
  return [...tags].sort();
}

export const DIET_META = {
  jain: { label: "Jain" },
  vegan: { label: "Vegan" },
  eggless: { label: "Eggless" },
  vrat: { label: "Vrat" },
  "halal-safe": { label: "Halal" },
  "diabetic-friendly": { label: "Diabetic-friendly" },
  "low-sugar": { label: "Low sugar" },
  "high-protein": { label: "High protein" },
};

// Words as people type them: "cafe" finds "Café", "tea" finds "Iced tea" but not "steamed milk".
export const wordsIn = (value) => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export const wordText = (parts) => ` ${parts.flatMap(wordsIn).join(" ")}`;

// Every typed word has to start a word of the item.
export function matchesSearch(item, query) {
  const text = wordText([item.name, item.desc, item.categoryLabel, ...(item.tags || []), ...(item.ingredients || [])]);
  return wordsIn(query).every((w) => text.includes(` ${w}`));
}

// The diets a menu can be narrowed to (order = display order).
export const DIET_FILTERS = ["jain", "vegan", "eggless", "vrat", "halal-safe", "diabetic-friendly", "low-sugar", "high-protein"];

// People rely on these for belief or health, so a suggestion in place of an item that has
// one must have it too.
const STRICT = ["jain", "vegan", "eggless", "vrat", "halal-safe"];
const dietOf = (i) => (Array.isArray(i.diet) ? i.diet : []);
export const keepsDiet = (from, to) => (from.veg === false || to.veg !== false) && STRICT.every((t) => !dietOf(from).includes(t) || dietOf(to).includes(t));

// Food and drinks that can be ordered at this outlet this minute. Every suggestion starts here.
export const orderable = (items) => items.filter((i) => i.live !== false && i.available !== false && i.type !== "merch");

// What to have instead of something that is sold out: the same kind of thing, close in price.
export function substitutesFor(item, items, limit = 2) {
  const shared = (i) => (i.tags || []).filter((t) => (item.tags || []).includes(t)).length;
  const gap = (i) => Math.abs(i.price - item.price) / Math.max(1, item.price);
  return orderable(items)
    .filter((i) => i.id !== item.id && i.category === item.category && item.type !== "merch" && keepsDiet(item, i))
    .sort((a, b) => shared(b) - gap(b) - (shared(a) - gap(a)) || a.name.localeCompare(b.name))
    .slice(0, limit);
}

// A gentler choice in the same category: at most half the sugar and no more calories. Only
// items whose nutrition the café has filled in can be compared.
export function lighterSwap(item, items) {
  if ((item.sugar ?? 0) < 12) return null; // already light, nothing to suggest
  return (
    orderable(items)
      .filter((i) => i.id !== item.id && i.category === item.category && nutritionKnown(i) && keepsDiet(item, i))
      .filter((i) => (i.sugar ?? 99) <= item.sugar * 0.5 && (i.kcal ?? 99) <= (item.kcal ?? 0) * 1.1)
      .sort((a, b) => (a.sugar ?? 0) - (b.sugar ?? 0))[0] || null
  );
}

// 400mg is the widely-cited adult daily guideline — used for the meter only,
// never as medical advice.
export const CAFFEINE_DAILY_LIMIT = 400;

const FOODISH = /food|bak|snack|dessert|sandwich|croissant|toast|cookie|cake|muffin|burger|wrap|salad|pasta|pizza/;
export const isFoodish = (i) => FOODISH.test(`${i.categoryKey || ""} ${i.categoryLabel || ""} ${i.name || ""}`.toLowerCase());

// Is a choice of milk worth asking about? Only for drinks made with milk.
export function takesMilk(item) {
  if (item.type === "merch" || isFoodish(item)) return false;
  const made = item.ingredients || [];
  return made.length ? made.some((i) => /milk/i.test(i)) : /coffee|latte|chai|blended/i.test(`${item.categoryKey || ""} ${item.categoryLabel || ""} ${item.name || ""}`);
}

// Cart pairing: what goes well with what's already in the bag. Rule-based:
// drinks pair with food and vice versa; signatures and cheap add-ons first;
// never something already in the bag, sold out, or that breaks a diet everything else keeps.
export function pairSuggestions(cartLines, items, limit = 3) {
  const inCart = new Set(cartLines.map((l) => l.id));
  const cartItems = cartLines.map((l) => items.find((i) => i.id === l.id)).filter(Boolean);
  if (!cartItems.length) return [];
  const cartHasFood = cartItems.some(isFoodish);
  const cartHasDrink = cartItems.some((i) => !isFoodish(i));
  const allVeg = cartItems.every((i) => i.veg !== false);
  const held = STRICT.filter((t) => cartItems.every((i) => dietOf(i).includes(t)));
  return orderable(items)
    .filter((i) => !inCart.has(i.id) && (!allVeg || i.veg !== false) && held.every((t) => dietOf(i).includes(t)))
    .map((i) => {
      let score = (i.rating ?? 0) + (i.signature ? 1.5 : 0);
      if (cartHasDrink && !cartHasFood && isFoodish(i)) score += 2;      // drink alone → pitch a bite
      if (cartHasFood && !cartHasDrink && !isFoodish(i)) score += 2;     // food alone → pitch a drink
      if (i.price <= 250) score += 0.5;                                  // easy yes
      return { item: i, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.item);
}
