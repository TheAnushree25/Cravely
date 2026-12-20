import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { recordAudit } from "@/lib/audit";
import { decryptSecret, encryptionEnabled, encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { getTenantLLMConfig, llmEnabled, providerFor, testLLM } from "@/lib/llm";
import { sharedLimit } from "@/lib/rateLimit";
import { envBaseDomain, envPlatformHost } from "@/modules/access/hosts";
import { cleanEmail } from "@/modules/access/password";
import { checkGstin } from "@/modules/branches/rules";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { fingerprint } from "@/modules/shared/idempotency";
import { withLock } from "@/modules/shared/live";
import { INVITE_HOURS } from "@/modules/staff/rules";

const must = (value, ok, message) => { if (!ok) throw new AppError(message); return value; };
const whole = (min, max, message) => (v) => { const n = wholeNumber(v ?? "", { min, max }); return must(n, n !== null, message); };
const fits = (max, shape, message) => (v) => { const s = text(v, max); return must(s, shape.test(s), message); };

// Everything the platform team can set. `start` counts until somebody saves something else,
// `clean` turns what was typed into what is kept. Kept in the database as "invoice.prefix".
const FIELDS = {
  invoice: {
    issuer: { start: "Cravely", clean: fits(120, /\S/, "Enter the name that goes on your invoices.") },
    address: { start: "", clean: (v) => text(v, 300) },
    gstin: { start: "", clean: (v) => { const g = checkGstin(v); return must(g.value, g.ok, g.error); } },
    prefix: { start: "CRV", clean: (v) => fits(10, /^[A-Z0-9]{2,6}$/, "The invoice prefix is 2 to 6 letters or digits.")(String(v ?? "").toUpperCase()) },
    taxPct: { start: 18, clean: whole(0, 28, "GST is a whole number from 0 to 28.") },
    dueDays: { start: 7, clean: whole(0, 90, "Give cafés 0 to 90 days to pay.") },
    instructions: { start: "", clean: (v) => text(v, 600) },
  },
  newCafe: {
    planCode: { start: "growth", clean: (v) => text(v, 60) },
    trialDays: { start: 14, clean: whole(0, 90, "A trial is 0 to 90 days.") },
    gstRate: { start: 5, clean: whole(0, 28, "GST is a whole number from 0 to 28.") },
    loyaltyEarnRate: { start: 10, clean: whole(0, 100, "Points for every ₹100 is a whole number from 0 to 100.") },
  },
  ai: {
    baseUrl: { start: "https://api.openai.com/v1", clean: (v, look) => publicAddress(v, look) },
    model: { start: "gpt-4o-mini", clean: fits(120, /^\w[\w.:/@-]*$/, "Enter the model's name exactly as the provider writes it.") },
  },
  support: {
    phone: { start: "", clean: fits(20, /^$|^\+?\d[\d ()-]{6,18}$/, "Enter a phone number, like +91 98765 43210.") },
    email: { start: "", clean: (v) => (text(v) ? must(cleanEmail(v), cleanEmail(v), "Enter a valid email address.") : "") },
  },
};
const AI_KEY = "ai.key";
const CALLED = { invoice: "invoice", newCafe: "new café", ai: "AI", support: "contact" }; // in the audit log

const stored = async (db) => new Map((await db.platformSetting.findMany()).map((r) => [r.key, r.value]));

function read(kept, group) {
  return Object.fromEntries(Object.entries(FIELDS[group]).map(([name, { start }]) => {
    const value = kept.get(`${group}.${name}`);
    return [name, typeof start === "number" ? wholeNumber(value ?? "", { fallback: start }) : value ?? start];
  }));
}

// What the rest of the app reads: invoices, setting up a café, AI and how to reach us.
export async function platformSettings(db = prisma) {
  const kept = await stored(db);
  return { invoice: read(kept, "invoice"), newCafe: read(kept, "newCafe"), ai: { ...read(kept, "ai"), keySet: !!kept.get(AI_KEY) }, support: read(kept, "support") };
}

// The platform's own AI account, for cafés that don't have one: { key, base, model }, or null
// when no key is kept here. It comes after a café's own key and before the server's.
export async function platformAi(db = prisma) {
  const kept = await stored(db);
  const key = decryptSecret(kept.get(AI_KEY));
  const { baseUrl: base, model } = read(kept, "ai");
  return key ? { key, base, model } : null;
}

/* ------------------------------- AI addresses ------------------------------- */

// Addresses that only exist inside a network. A key must never travel there, and nobody
// should be able to make the server look around in its own network.
const INSIDE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]]) INSIDE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]]) INSIDE.addSubnet(net, bits, "ipv6");
export const isInside = (ip) => INSIDE.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");

// The address of an AI provider: https, public, and without anything secret in it.
export async function publicAddress(value, look = lookup) {
  let url;
  try { url = new URL(text(value, 300)); } catch { throw new AppError("Enter the full address, like https://api.openai.com/v1."); }
  must(url, url.protocol === "https:", "The address has to start with https://.");
  must(url, !url.username && !url.password && !url.search && !url.hash, "Leave out any password and everything after a ? or #.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const found = isIP(host) ? [{ address: host }] : await look(host, { all: true }).catch(() => []);
  must(url, found.length, "That address can't be found. Check the spelling.");
  must(url, !found.some((f) => isInside(f.address)), "That address is inside a private network. Use the provider's public one.");
  return url.href.replace(/\/+$/, "");
}

const sameServer = (a, b) => { try { return new URL(a).origin === new URL(b).origin; } catch { return false; } };

function typedKey(value) {
  const key = typeof value === "string" ? value.trim() : "";
  if (!key) return "";
  return must(key, /^[\x21-\x7e]{8,400}$/.test(key), "That doesn't look like a key. Copy it again, without spaces.");
}

/* ------------------------------- The settings page ------------------------------- */

const revOf = (kept, group) => fingerprint([...kept].filter(([key]) => key.startsWith(`${group}.`)).sort()).slice(0, 20);

function keyState(kept) {
  const secret = kept.get(AI_KEY);
  const key = decryptSecret(secret);
  return { set: !!secret, readable: !!key, last4: key ? key.slice(-4) : "" };
}

export async function settingsPage(db = prisma) {
  const [kept, plans] = await Promise.all([
    stored(db), db.plan.findMany({ where: { active: true }, orderBy: [{ sort: "asc" }, { name: "asc" }], select: { code: true, name: true } }),
  ]);
  return {
    groups: Object.fromEntries(Object.keys(FIELDS).map((group) => [group, { rev: revOf(kept, group), fields: read(kept, group) }])),
    key: { ...keyState(kept), onServer: llmEnabled() },
    plans,
    // Decided by the server or the code, shown so nobody has to ask.
    fixed: [
      ["This console", envPlatformHost()],
      ["A café's address", `its-name.${envBaseDomain()}`],
      ["Signed in for", "8 hours here, 12 hours at a café"],
      ["Invitation links", `Work once, for ${INVITE_HOURS} hours`],
      ["Approval PINs", "Six digits. Five wrong tries block them for 15 minutes"],
      ["Saved AI keys", encryptionEnabled() ? "Encrypted" : "Not encrypted, KEY_ENCRYPTION_KEY is missing"],
    ].map(([label, value]) => ({ label, value })),
  };
}

// Saves one group. `rev` is what the person was looking at, so two people can't undo each
// other's work without noticing.
export async function saveSettings(person, { group, rev, fields }, { look } = {}) {
  if (!Object.hasOwn(FIELDS, group ?? "") || !fields || typeof fields !== "object") throw new AppError("Choose what to save.");
  const next = {};
  for (const [name, { clean }] of Object.entries(FIELDS[group])) if (fields[name] !== undefined) next[name] = await clean(fields[name], look);
  const key = group === "ai" ? typedKey(fields.key) : "";
  if (key && process.env.NODE_ENV === "production" && !encryptionEnabled()) throw new AppError("This server can't keep a key safely yet. Ask a developer to set KEY_ENCRYPTION_KEY first.", 409);

  return withLock("platform", "settings", async (tx) => {
    const kept = await stored(tx);
    if (rev !== revOf(kept, group)) throw new AppError("Somebody else just changed these settings. Open them again to see the latest.", 409);
    const now = read(kept, group);
    const changed = Object.keys(next).filter((name) => next[name] !== now[name]);
    if (changed.includes("planCode") && !(await tx.plan.count({ where: { code: next.planCode, active: true } }))) throw new AppError("Choose one of the plans.");
    if (key) { next.key = encryptSecret(key); changed.push("key"); }
    else if (group === "ai" && kept.get(AI_KEY)) {
      if (fields.removeKey === true) { next.key = ""; changed.push("key"); }
      else if (next.baseUrl && !sameServer(next.baseUrl, now.baseUrl)) throw new AppError("This is another provider's address, so enter its key as well.");
    }
    for (const name of changed) {
      const row = { value: String(next[name]), updatedBy: person.id };
      await tx.platformSetting.upsert({ where: { key: `${group}.${name}` }, update: row, create: { key: `${group}.${name}`, ...row } });
    }
    if (changed.length) await recordAudit({ person, action: "platform.settings", target: CALLED[group], meta: { changed }, tx });
    return { changed };
  });
}

/* ------------------------------- Trying an AI account ------------------------------- */

const WAIT_MS = 15_000;

// What answers for a café without its own account: the platform's, or else the server's.
const sharedAi = async () => (await platformAi()) || getTenantLLMConfig(null);

export async function aiDefaults() {
  const { key, base, model } = await sharedAi();
  return { enabled: !!key, defaultModel: model, defaultBaseUrl: base, defaultProvider: providerFor({ key, base }) };
}

// One tiny question to a café's account, or to the platform's. What isn't typed in comes from
// what is saved, but a saved key only goes to the address it was saved with: anybody could
// read it by pointing it at a server of their own.
export async function testAi(person, { tenantId, apiKey, baseUrl, model }, { ask = testLLM, look } = {}) {
  if (!(await sharedLimit(`ai-test:${person.id}`, { limit: 10, windowMs: 600_000 })).ok) throw new AppError("That's enough tests for now. Try again in ten minutes.", 429);
  const cafe = tenantId ? await prisma.tenant.findUnique({ where: { id: String(tenantId) } }) : null;
  if (tenantId && !cafe) throw notFound("That café");
  const saved = decryptSecret(cafe?.aiApiKey) ? await getTenantLLMConfig(cafe) : await sharedAi();
  const typed = typedKey(apiKey);
  const base = text(baseUrl) ? await publicAddress(baseUrl, look) : typed ? (await getTenantLLMConfig(null)).base : saved.base;
  if (!typed && !saved.key) throw new AppError("Enter a key first.");
  if (!typed && !sameServer(base, saved.base)) throw new AppError("This is another provider's address, so enter its key as well.");
  const account = { key: typed || saved.key, base, model: text(model, 120) || saved.model };

  let timer;
  const late = new Promise((done) => { timer = setTimeout(() => done({ ok: false, error: "It didn't answer within 15 seconds." }), WAIT_MS); });
  const { ok, error } = await Promise.race([ask(account), late]).finally(() => clearTimeout(timer));
  await recordAudit({ person, action: "ai.test", target: cafe ? cafe.slug : "platform", tenantId: cafe?.id ?? null, meta: { worked: !!ok, model: account.model } });
  // A provider may repeat the key in its answer, so it is taken out.
  return { ok: !!ok, model: account.model, provider: providerFor(account), ...(ok ? {} : { error: text(String(error || "It gave no answer.").replaceAll(account.key, "…"), 200) }) };
}
