// Plain rules for the platform's café pages: what a state means, which web addresses are
// allowed, and what a new café needs. The screens use them, and the server checks again.
import { RESERVED } from "@/modules/access/hosts";
import { cleanEmail } from "@/modules/access/password";
import { checkColour } from "@/modules/branding/variants";
import { AppError, text, wholeNumber } from "@/modules/shared/errors";
import { formatPaise } from "@/modules/shared/money";
import { shortDay } from "@/modules/shared/time";

export const CAFE_STATE = {
  onboarding: { label: "Being set up", tone: "warn", says: "The team can prepare everything. Guests can't order yet." },
  active: { label: "Open", tone: "good", says: "Guests can order." },
  suspended: { label: "Suspended", tone: "bad", says: "Guests can't see it, and the team can only open their plan and support." },
};
// Only "active" takes orders. Old rows say "trial", which can't, so it counts as being set up.
export const stateOf = (status) => (Object.hasOwn(CAFE_STATE, status) ? status : "onboarding");

// What the platform may switch on and off for one café.
export const SWITCHES = [
  { key: "posEnabled", label: "Till", hint: "Bills at the counter, shifts and the day close." },
  { key: "aiAssistant", label: "AI assistant for guests", hint: "The café can also change this in its settings." },
  { key: "aiCopyOn", label: "AI dish descriptions" },
  { key: "aiImagesOn", label: "AI dish pictures" },
];

/* ------------------------------- Web address ------------------------------- */
export const cleanSlug = (value) => String(value ?? "").trim().toLowerCase();

// What is wrong with the first part of a web address, or null when it can be used.
export function slugProblem(slug) {
  if (!slug) return "Choose a web address.";
  if (!/^[a-z0-9-]+$/.test(slug)) return "Use only letters, digits and hyphens.";
  if (slug.length < 3 || slug.length > 30) return "Use 3 to 30 characters.";
  if (slug.startsWith("-") || slug.endsWith("-")) return "Start and end with a letter or a digit.";
  // Browsers read "xn--…" as a name in another script.
  if (slug.includes("--")) return "Use one hyphen at a time.";
  if (RESERVED.has(slug)) return "That address is kept for Cravely. Choose another.";
  return null;
}

// "Café Brew & Bloom" -> "cafe-brew-bloom"
export const suggestSlug = (name) => String(name ?? "").normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 30).replace(/-+$/, "");

// Usual addresses of AI providers. Any other one that speaks the same language works as well.
export const AI_PROVIDERS = {
  openai: { label: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  anthropic: { label: "Anthropic", baseUrl: "https://api.anthropic.com", model: "claude-opus-4-8" },
  groq: { label: "Groq", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
};

// A darker shade of the main colour, for headings.
export const darker = (hex) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.6).toString(16).padStart(2, "0")).join("")}`;

/* ------------------------------- A new café ------------------------------- */
export const MENUS = {
  starter: { label: "Starter menu", hint: "Coffee, tea and food to begin with. The café changes it later." },
  csv: { label: "From a file", hint: "A CSV file with at least a name and a price column." },
  blank: { label: "Empty", hint: "The café adds its own dishes." },
};
export const MAX_TABLES = 60;

// `field` tells the form where to point.
export const wrong = (field, message, status = 400) => new AppError(message, status, { field });

// What was typed about a new café, checked and tidied. Unknown fields are left out, so the
// same form sent again always gives the same answer.
export function readNewCafe(body) {
  const name = text(body.name, 80);
  if (!name) throw wrong("name", "Enter the café's name.");
  const planCode = text(body.planCode, 40);
  if (!planCode) throw wrong("planCode", "Choose a plan.");
  const trialDays = wholeNumber(body.trialDays, { max: 90 });
  if (trialDays === null) throw wrong("trialDays", "A trial is 0 to 90 days.");
  const tables = wholeNumber(body.tables, { max: MAX_TABLES });
  if (tables === null) throw wrong("tables", `Start with 0 to ${MAX_TABLES} tables.`);
  const [brand, dark] = [checkColour(body.brandHex), checkColour(body.darkHex)];
  if (!brand.ok) throw wrong("brandHex", brand.error);
  if (!dark.ok) throw wrong("darkHex", dark.error);
  if (!Object.hasOwn(MENUS, body.menu ?? "")) throw wrong("menu", "Choose how the menu starts.");
  const csv = body.menu === "csv" ? String(body.csv ?? "") : "";
  if (body.menu === "csv" && !csv.trim()) throw wrong("menu", "Choose the file with the menu.");
  const ownerName = text(body.ownerName, 80);
  if (!ownerName) throw wrong("ownerName", "Enter the owner's name.");
  const ownerEmail = cleanEmail(body.ownerEmail);
  if (!ownerEmail) throw wrong("ownerEmail", "Enter a valid email address for the owner.");
  const slug = cleanSlug(body.slug), problem = slugProblem(slug);
  if (problem) throw wrong("slug", problem);
  return {
    name, slug, address: text(body.address, 160), planCode, cycle: body.cycle === "annual" ? "annual" : "monthly", trialDays, tables,
    brandHex: brand.value, darkHex: dark.value, menu: body.menu, csv, ownerName, ownerEmail,
    leadId: text(body.leadId, 60) || null,
  };
}

/* ------------------------------ What needs doing ------------------------------ */

// What a café still lacks before guests may order there.
export const missingToOpen = ({ outlets, dishes, owner }) => [
  !outlets && "Add an outlet.",
  !dishes && "Put at least one dish on the menu.",
  owner?.status !== "active" && "The owner has to sign in once.",
].filter(Boolean);

const QUIET_DAYS = 7, SOON_DAYS = 3, DAY = 86_400_000;
const people = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// What somebody should look at, the most urgent first: [{ id, text, tab }]. A part is left
// out when the person may not see it (`unpaid` and `tickets` are then missing).
export function toDo(cafe, now = new Date()) {
  const { state, owner, outlets, dishes, unpaid, tickets, trialEndsAt, lastOrderAt, openedAt } = cafe;
  const list = [], add = (id, text, tab) => list.push({ id, text, tab });
  const first = owner?.name?.split(" ")[0] || "The owner";
  if (unpaid?.overduePaise) add("unpaid", `${formatPaise(unpaid.overduePaise)} is overdue since ${shortDay(unpaid.since)}.`, "plan");
  if (tickets?.open) {
    add("tickets", `${people(tickets.open, "support ticket is", "support tickets are")} open${tickets.late ? `, ${tickets.late} late` : ""}.`, "support");
  }
  if (state === "suspended") return list;

  if (outlets === 0) add("outlet", "It has no outlet yet.", "outlets");
  if (dishes === 0) add("menu", "The menu is empty, so there is nothing to order.");
  if (!owner) add("owner", "This café has no owner who can sign in.", "team");
  else if (owner.status === "invited") {
    add("owner", owner.linkUntil ? `${first} hasn't used the sign-in link yet.` : `${first}'s sign-in link ran out. Make a new one.`, "team");
  }
  if (trialEndsAt) {
    const left = new Date(trialEndsAt) - now;
    if (left < 0) add("trial", `The trial ended on ${shortDay(trialEndsAt)}.`, "plan");
    else if (left < SOON_DAYS * DAY) add("trial", `The trial ends on ${shortDay(trialEndsAt)}.`, "plan");
  }
  if (state === "active") {
    const since = lastOrderAt || openedAt;
    if (since && now - new Date(since) > QUIET_DAYS * DAY) add("quiet", `No orders since ${lastOrderAt ? "" : "it opened on "}${shortDay(since)}.`);
  }
  return list;
}
