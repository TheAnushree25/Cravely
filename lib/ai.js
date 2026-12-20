// The menu guide's own rules: which items fit what a guest typed, and why. Runs without any
// AI provider, and also checks what a provider says. Every reason comes from a fact the
// café has stored; a fact that is missing is never guessed.
import { DIET_META, orderable, wordsIn, wordText } from "./foodIntel";

export const QUESTION_MAX = 120; // in the address: /ai?q=…
export const MESSAGE_MAX = 500;  // in the conversation

export const QUICK_PROMPTS = [
  { id: "cold", label: "Cold and refreshing" },
  { id: "pickme", label: "A pick-me-up" },
  { id: "sweet", label: "Something sweet" },
  { id: "vegan", label: "Vegan" },
  { id: "protein", label: "High protein" },
  { id: "light", label: "Under 150 kcal" },
  { id: "lowcaf", label: "Low caffeine" },
];

// A wrong answer here can hurt somebody, so the guide doesn't answer these at all.
const ALLERGY = /allerg|gluten|celiac|coeliac|intoleran|nut.?free|no nuts|without nuts|peanut|anaphyla/;
export const asksAboutAllergy = (query) => ALLERGY.test(String(query || "").toLowerCase());
const ALLERGY_REPLY = "I can't promise anything about allergies. Each item's page shows what the café has listed. Please ask the team before you order.";

// Words → the diet tag the café must have put on the item.
const DIETS = [
  [/vegan|plant.?based|dairy.?free|no dairy|lactose/, "vegan"],
  [/\bjain\b/, "jain"],
  [/eggless|egg.?free|no eggs?|without eggs?/, "eggless"],
  [/\bvrat\b|fasting|upvas/, "vrat"],
  [/halal/, "halal-safe"],
  [/diabet/, "diabetic-friendly"],
  [/low.?sugar|less sugar|sugar.?free|no sugar/, "low-sugar"],
];

// Words → how to rank, the reason to give, and which items have the fact we need.
const WISHES = [
  { when: /low.?caffeine|less caffeine|decaf|no caffeine|evening|night|sleep|\bkids?\b/, intro: "Lowest in caffeine first:",
    fits: (i) => i.caffeine > 0 || hasTag(i, "low-caffeine"), score: (i) => 300 - i.caffeine, why: (i) => (i.caffeine > 0 ? `${i.caffeine} mg caffeine` : "marked low in caffeine") },
  { when: /pick.?me.?up|energy|awake|caffeine|strong|tired|sleepy/, intro: "The most caffeine first:",
    fits: (i) => i.caffeine > 0, score: (i) => i.caffeine, why: (i) => `${i.caffeine} mg caffeine` },
  { when: /under 150/, intro: "These are listed at 150 kcal or less:",
    fits: (i) => i.kcal > 0 && i.kcal <= 150, score: (i) => 300 - i.kcal, why: (i) => `${i.kcal} kcal` },
  { when: /\blight\b|low.?cal|diet\b|healthy|fewer calories|few calories/, intro: "Lightest first, by the calories the café has listed:",
    fits: (i) => i.kcal > 0, score: (i) => 1000 - i.kcal, why: (i) => `${i.kcal} kcal` },
  { when: /protein|filling|hungry|breakfast|\bmeal\b|lunch/, intro: "The most protein first:",
    fits: (i) => i.protein > 0, score: (i) => i.protein, why: (i) => `${i.protein} g protein` },
  { when: /cold|iced|refresh|summer|hot day/, intro: "Cold ones:", fits: (i) => hasTag(i, "cold") || hasTag(i, "refreshing"), why: () => "served cold" },
  { when: /sweet|dessert|treat|chocolate|indulg/, intro: "For a sweet tooth:", fits: (i) => hasTag(i, "sweet") || hasTag(i, "treat"), why: () => "on the sweet side" },
  { when: /\bhot\b|warm|cosy|cozy|winter/, intro: "Something warm:", fits: (i) => hasTag(i, "hot"), why: () => "served hot" },
];
const hasTag = (item, tag) => (item.tags || []).includes(tag);

const SMALL = new Set(["a", "an", "the", "and", "or", "for", "with", "some", "something", "me", "my", "i", "want", "need", "like", "please", "can", "you", "have", "what",
  "good", "best", "is", "are", "in", "on", "of", "to", "do", "any", "food", "drink", "drinks", "menu", "under", "kcal", "less", "more", "very", "really", "today", "now"]);
const asked = (q) => wordsIn(q).filter((w) => w.length > 2 && !SMALL.has(w));
const about = (i) => wordText([i.name, i.categoryLabel, ...(i.ingredients || []), ...(i.tags || [])]);

// Why this item, for this question, from stored facts only.
export function reasonFor(item, query) {
  const q = String(query || "").toLowerCase();
  const diet = DIETS.filter(([re, tag]) => re.test(q) && (item.diet || []).includes(tag)).map(([, tag]) => `marked ${DIET_META[tag].label.toLowerCase()}`);
  const wish = WISHES.find((w) => w.when.test(q) && w.fits(item));
  const made = !diet.length && !wish && (item.ingredients || []).find((i) => asked(q).some((w) => wordText([i]).includes(` ${w}`)));
  const reasons = [...diet, ...(wish ? [wish.why(item)] : []), ...(made ? [`made with ${made.toLowerCase()}`] : [])];
  if (reasons.length) return reasons.slice(0, 2).join(", ");
  return item.signature ? "a house signature" : item.categoryLabel || "on the menu today";
}

// Only the items the café has marked for what was asked. Nothing asked: all of them.
export function forDiet(query, items) {
  const q = String(query || "").toLowerCase();
  const tags = DIETS.filter(([re]) => re.test(q)).map(([, tag]) => tag);
  const veg = /\bveg\b|vegetarian/.test(q) && !/non.?veg/.test(q);
  return {
    asked: [...tags.map((t) => DIET_META[t].label.toLowerCase()), ...(veg ? ["veg"] : [])].join(" and "),
    items: items.filter((i) => tags.every((t) => (i.diet || []).includes(t)) && (!veg || i.veg !== false)),
  };
}

// items: the outlet's catalogue → { intro, picks: [{ item, why }] }
export function recommend(query, items, limit = 3) {
  const q = String(query || "").toLowerCase();
  if (asksAboutAllergy(q)) return { intro: ALLERGY_REPLY, picks: [] };

  const { asked: diet, items: allowed } = forDiet(q, orderable(items || []));
  if (!allowed.length) {
    return { intro: diet ? `Nothing that can be ordered right now is marked ${diet}. The team can tell you more.` : "Nothing can be ordered right now. The team can tell you more.", picks: [] };
  }
  const answer = (intro, list) => ({ intro, picks: list.slice(0, limit).map((item) => ({ item, why: reasonFor(item, q) })) });
  const words = asked(q);
  const hits = (i) => words.filter((w) => about(i).includes(` ${w}`)).length;
  const signatures = allowed.filter((i) => i.signature);

  const wish = WISHES.find((w) => w.when.test(q));
  const fitting = wish ? allowed.filter(wish.fits) : [];
  if (fitting.length) {
    const score = (i) => hits(i) * 1000 + (wish.score ? wish.score(i) : 0) + (i.signature ? 1 : 0);
    return answer(diet ? `Marked ${diet}. ${wish.intro}` : wish.intro, fitting.sort((a, b) => score(b) - score(a)));
  }
  if (diet) return answer(`The café has marked these ${diet}:`, allowed.sort((a, b) => hits(b) - hits(a)));
  const named = allowed.filter(hits).sort((a, b) => hits(b) - hits(a));
  if (named.length) return answer("These come closest:", named);
  if (signatures.length) return answer(wish ? "The café hasn't listed anything like that. These are its signatures:" : "Not sure yet? Start with a house signature:", signatures);
  return answer(wish ? "The café hasn't listed anything like that. You can order these now:" : "Here are a few things you can order now:", allowed);
}

export function promptText(id) {
  return QUICK_PROMPTS.find((p) => p.id === id)?.label || id;
}

// A provider's sentence is shown only when it promises nothing we can't check: no numbers,
// no diets, health or allergies, nothing about how or when something was made.
const CLAIM = /\d|₹|%|vegan|vegetarian|\bveg\b|jain|halal|vrat|eggless|egg|dairy|lactose|gluten|nut|allerg|sugar|calor|kcal|caffein|protein|diabet|health|safe|organic|fresh|free|home.?made|guarante|http|www\./i;
export function safeSentence(value) {
  const s = String(value || "").replace(/\s+/g, " ").trim();
  return s && s.length <= 200 && !CLAIM.test(s) ? s : null;
}
