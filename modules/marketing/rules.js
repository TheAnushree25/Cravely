import { AppError, text } from "@/modules/shared/errors";

// Who a message can go to and what can be in it. The screen and the server use the same list.

export const BODY_MAX = 1000;

// What stands in for something about each guest.
export const PLACEHOLDERS = { name: "First name", points: "Their points", toReward: "Points to a reward", tier: "Tier", brand: "Café name" };

const firstName = (name) => (name || "").trim().split(/\s+/)[0].replace(/[^\p{L}\p{M}\p{N}'’.-]/gu, "") || "there";

export function personalize(template, person, brand) {
  const values = { name: firstName(person.name), points: person.points, toreward: person.toReward ?? 0, tier: person.tier, brand };
  return template.replace(/\{\s*(\w+)\s*\}/g, (whole, key) => values[key.toLowerCase()] ?? whole).trim();
}

export const uses = (template, placeholder) => new RegExp(`\\{\\s*${placeholder}\\s*\\}`, "i").test(template);

export function cleanTemplate(value) {
  const words = text(value, BODY_MAX + 1), known = Object.keys(PLACEHOLDERS).map((p) => p.toLowerCase());
  if (!words) throw new AppError("Write the message first.");
  if (words.length > BODY_MAX) throw new AppError(`Keep the message under ${BODY_MAX} characters.`);
  const unknown = (words.match(/\{[^{}]*\}/g) || []).find((p) => !known.includes(p.slice(1, -1).trim().toLowerCase()));
  if (unknown) throw new AppError(`${unknown} isn't something we can fill in. Use the buttons under the text.`);
  return words;
}

// `has` decides about one person from modules/marketing/audience.js. `start` is a first
// sentence to work from; it never promises an offer, because only the owner can.
const GROUPS = [
  { id: "all", label: "Everyone", note: "All guests who get messages", has: () => true, start: "Hi {name}, this week at {brand}: " },
  { id: "loyal", label: "Regulars", note: "5 orders or more", has: (p) => p.orders >= 5, start: "Hi {name}, thank you for coming to {brand} so often. It means a lot to us." },
  { id: "near_reward", label: "Close to a reward", note: "80 points or less to go", has: (p) => p.toReward > 0 && p.toReward <= 80, start: "Hi {name}, you have {points} points at {brand}. Only {toReward} more and you can pick a reward." },
  { id: "lapsed", label: "Not been lately", note: "No order for 30 days", has: (p) => p.daysAway >= 30, start: "Hi {name}, we haven't seen you at {brand} for a while. Come by when you're near, we'd love to see you." },
  { id: "new", label: "New guests", note: "Joined in the last 14 days", has: (p) => p.daysHere <= 14 && p.orders <= 1, start: "Hi {name}, thanks for trying {brand}. You already have {points} points, and they count towards a reward." },
];

// The café's own tiers come after the fixed groups. The lowest one is nearly everybody.
export function groupsOf(tiers) {
  const above = [...tiers].sort((a, b) => a.min - b.min).slice(1);
  return [...GROUPS, ...above.map((t) => ({
    id: `tier:${t.name}`, label: t.name, note: `${t.name} tier`, has: (p) => p.tier === t.name, start: "Hi {name}, you're one of our {tier} guests at {brand}. Thank you for that.",
  }))];
}

// What a provider answered, in words the owner can act on.
export function plainReason(error) {
  if (!/^(meta|twilio|bsp)\b|fetch failed|aborted|timeout|E[A-Z]{4,}/.test(error || "")) return error || "Not known";
  if (/\b40[13]\b/.test(error)) return "WhatsApp didn't accept the key";
  if (/\b429\b/.test(error)) return "Too many messages at once";
  if (/\b(400|404|422)\b/.test(error)) return "WhatsApp refused the message or the number";
  return "WhatsApp couldn't be reached";
}
