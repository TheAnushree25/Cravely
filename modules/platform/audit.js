import { recordAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { sharedLimit } from "@/lib/rateLimit";
import { normaliseRole, PLATFORM_ROLE_LABEL, ROLE_LABEL } from "@/modules/access/rules";
import { csvCell } from "@/modules/shared/csv";
import { AppError, text } from "@/modules/shared/errors";
import { parseMap } from "@/modules/shared/json";
import { dayRange, IST_OFFSET_MIN, isDateStr } from "@/modules/shared/time";
import { like, maskEmail, maskPhone } from "./users";

/* ------------------------------- Words ------------------------------- */

// What somebody did, said after their name. {it|…} is what it was done to, with the words to
// use when that has no readable name. {cafe} is the café, {at} and {for} add it when there is one.
const SAYS = {
  "platform.team.invite": "invited {it|someone} to the team",
  "platform.team.accept": "joined the team",
  "platform.team.password": "chose a new password",
  "platform.team.link": "made a sign-in link for {it|someone}",
  "platform.team.role": "changed the role of {it|someone}",
  "platform.team.deactivate": "disabled {it|someone}",
  "platform.team.enable": "brought {it|someone} back",
  "platform.team.revoke": "signed {it|someone} out everywhere",
  "platform.settings": "changed the {it|} settings",
  "ai.test": "tested the AI account{for}",
  "pitch.upload": "uploaded the pitch deck",
  "audit.export": "downloaded the audit log",
  "users.open": "looked up {it|a person}{at}",
  "tenant.create": "set up {cafe}",
  "tenant.open": "opened {cafe} for guests",
  "tenant.suspend": "suspended {cafe}",
  "tenant.resume": "brought {cafe} back",
  "tenant.update": "changed the details of {cafe}",
  "tenant.switches": "switched features of {cafe}",
  "tenant.ai_config": "changed the AI account of {cafe}",
  "tenant.owner_link": "made a sign-in link for the owner of {cafe}",
  "subscription.start": "started the plan of {cafe}",
  "subscription.activate": "activated the plan of {cafe}",
  "subscription.change": "changed the plan of {cafe}",
  "subscription.trial": "changed the trial of {cafe}",
  "subscription.cancel": "cancelled the plan of {cafe}",
  "subscription.restart": "restarted the plan of {cafe}",
  "plan.update": "changed the {it|} plan",
  "plan.export": "downloaded the plans",
  "billing.issue": "made invoice {it|}{for}",
  "billing.collect": "recorded a payment for invoice {it|}{for}",
  "billing.void": "voided invoice {it|}{for}",
  "billing.pdf": "downloaded invoice {it|}{for}",
  "billing.export": "downloaded the billing list",
  "lead.enquiry": "sent an enquiry",
  "lead.create": "added the lead {it|}",
  "lead.import": "imported leads",
  "lead.assign": "assigned the lead {it|}",
  "lead.stage": "moved the lead {it|}",
  "lead.next": "planned the next step for {it|a lead}",
  "lead.won": "turned the lead {it|} into a café",
  "support.open": "opened ticket {it|}{for}",
  "support.reply": "answered ticket {it|}{for}",
  "support.note": "wrote a note on ticket {it|}{for}",
  "support.close": "closed ticket {it|}{for}",
  "support.reopen": "opened ticket {it|}{for} again",
  "support.ours": "marked ticket {it|}{for} as ours to answer",
  "support.wait": "marked ticket {it|}{for} as waiting for the café",
  "support.priority": "changed the priority of ticket {it|}{for}",
  "support.assign": "assigned ticket {it|}{for}",
  "announcement.publish": "sent the announcement {it|}",
  "announcement.schedule": "scheduled the announcement {it|}",
  "announcement.cancel": "called off the announcement {it|}",
  "campaign.send": "sent a WhatsApp campaign{for}",
  "share.approve": "approved a shared post{at}",
  "share.reject": "declined a shared post{at}",
};

// "trialDays" and "ai_config" become "trial days" and "ai config".
const plain = (key) => String(key).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[._-]+/g, " ").trim().toLowerCase();
const sentenceCase = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// The kinds of entries the page can filter by, with how their names begin.
export const KINDS = {
  cafes: ["Cafés", "tenant."],
  billing: ["Plans and billing", "subscription.", "billing.", "plan."],
  leads: ["Leads", "lead."],
  support: ["Support", "support."],
  messages: ["Announcements", "announcement.", "campaign."],
  team: ["Team", "platform.team."],
  settings: ["Settings", "platform.settings", "ai.", "pitch.", "health."],
  reads: ["Lookups and downloads", "users.", "audit.", "billing.export", "billing.pdf", "plan.export"],
};

/* ------------------------------- What may be shown ------------------------------- */

const SECRET = /token|secret|passw|hash|otp|\bpin\b|credential|authorization|cookie|\bkey\b/;
const NO_NAME = /^c[a-z0-9]{20,}$/; // a database id

// Nobody opens the log to look up a phone number, so it doesn't hand any out. Addresses of
// pages lose everything after the "?", where one-time links keep their secret.
export const tidy = (value) => text(value, 300)
  .replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, "$1")
  .replace(/[^\s@<>"',;:()]+@[^\s@<>"',;:()]+\.[a-z]{2,}/gi, maskEmail)
  .replace(/(?<![\d-])(?:\+?91[ -]?)?[6-9]\d{4}[ -]?\d{5}(?!\d)/g, maskPhone);

const said = (v) => (v === null || v === undefined || v === "" ? "none" : v === true ? "yes" : v === false ? "no" : tidy(v));
// Lists mostly name the fields that changed: "taxPct" reads as "tax pct".
const listed = (v) => (v && typeof v === "object" ? "…" : /^[a-z]+([A-Z][a-z]*)+$/.test(v) ? plain(v) : said(v));

// The stored details as lines that can be read: [{ label, value }]
export function details(meta, under = "") {
  return Object.entries(parseMap(meta)).flatMap(([key, value]) => {
    const name = plain(key), label = sentenceCase(under ? `${under}, ${name}` : name);
    if (typeof value !== "boolean" && SECRET.test(name)) return [{ label, value: "hidden" }];
    if (Array.isArray(value)) return [{ label, value: value.map(listed).join(", ") || "none" }];
    return value && typeof value === "object" ? details(value, name) : [{ label, value: said(value) }];
  }).slice(0, 40);
}

export function sentence(action, { it = "", cafe = "" }) {
  const name = it && !NO_NAME.test(it) ? tidy(it) : "";
  const says = Object.hasOwn(SAYS, action) ? SAYS[action] : `${plain(action)}${name ? ": {it|}" : ""}{at}`;
  const fill = { cafe: cafe || name || "a café", at: cafe ? ` at ${cafe}` : "", for: cafe ? ` for ${cafe}` : "" };
  return says.replace(/\{(\w+)\|?([^}]*)\}/g, (_, word, other) => (word === "it" ? name || other : fill[word])).replace(/\s+/g, " ").trim();
}

const roleName = (role) => PLATFORM_ROLE_LABEL[role] || ROLE_LABEL[normaliseRole(role)] || "";

// Adds the names people and cafés go by today to a page of entries.
async function readable(rows) {
  const ids = (key) => [...new Set(rows.map((r) => r[key]).filter(Boolean))];
  const [users, cafes] = await Promise.all([
    prisma.user.findMany({ where: { OR: [{ role: "superadmin" }, { id: { in: ids("actorId") } }] }, select: { id: true, name: true, email: true, role: true } }),
    prisma.tenant.findMany({ where: { OR: [{ id: { in: ids("tenantId") } }, { slug: { in: ids("target") } }] }, select: { id: true, slug: true, name: true } }),
  ]);
  const byId = new Map(users.map((u) => [u.id, u]));
  const team = new Map(users.filter((u) => u.role === "superadmin").map((u) => [u.email.toLowerCase(), u.name || u.email]));
  const cafeBy = new Map(cafes.flatMap((c) => [[c.id, c], [c.slug, c]]));

  return rows.map((r) => {
    const actor = byId.get(r.actorId), mail = (r.actorEmail || "").toLowerCase();
    const cafe = cafeBy.get(r.tenantId) || cafeBy.get(r.target);
    return {
      id: r.id, at: r.createdAt, action: r.action,
      who: actor?.name || team.get(mail) || (r.actorEmail ? tidy(r.actorEmail) : "Cravely"),
      email: team.has(mail) ? r.actorEmail : tidy(r.actorEmail), role: roleName(r.actorRole),
      says: sentence(r.action, { it: team.get((r.target || "").toLowerCase()) || (cafe?.slug === r.target ? cafe.name : r.target), cafe: cafe?.name }),
      cafe: cafe ? { id: cafe.id, name: cafe.name } : null, details: details(r.meta),
    };
  });
}

/* ------------------------------- Finding entries ------------------------------- */

const day = (value) => {
  if (!value) return null;
  if (!isDateStr(value)) throw new AppError("Choose a day from the calendar.");
  return dayRange(value);
};

// `person` is a user id, `kind` one of KINDS, `cafe` part of a café's name, `from` and `to` days in India.
async function matching({ person, kind, cafe, from, to }) {
  const first = day(from), last = day(to);
  if (first && last && first.from > last.from) throw new AppError("The first day has to come before the last day.");
  const all = [];
  if (person) all.push({ actorId: text(person, 40) });
  if (kind) {
    if (!Object.hasOwn(KINDS, kind)) throw new AppError("Choose what to show from the list.");
    all.push({ OR: KINDS[kind].slice(1).map((begins) => ({ action: { startsWith: begins } })) });
  }
  if (text(cafe)) {
    const named = like(text(cafe, 80));
    const cafes = await prisma.tenant.findMany({ where: { OR: [{ name: named }, { slug: named }] }, select: { id: true, slug: true }, take: 200 });
    all.push({ OR: [{ tenantId: { in: cafes.map((c) => c.id) } }, { target: { in: cafes.map((c) => c.slug) } }] });
  }
  if (first) all.push({ createdAt: { gte: first.from } });
  if (last) all.push({ createdAt: { lt: last.to } });
  return all;
}

const newestFirst = [{ createdAt: "desc" }, { id: "desc" }];
const startAfter = (after) => (after ? { cursor: { id: String(after) }, skip: 1 } : {});
const PAGE = 50;

export async function auditPage(filters) {
  const rows = await prisma.auditLog.findMany({ where: { AND: await matching(filters) }, orderBy: newestFirst, take: PAGE + 1, ...startAfter(filters.after) });
  const people = await prisma.user.findMany({ where: { role: "superadmin" }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } });
  return {
    rows: await readable(rows.slice(0, PAGE)), next: rows.length > PAGE ? rows[PAGE - 1].id : null,
    people: people.map((p) => ({ id: p.id, name: p.name || p.email })), kinds: Object.entries(KINDS).map(([id, [label]]) => ({ id, label })),
  };
}

/* ------------------------------- Download ------------------------------- */

const MOST = 50_000;
const BATCH = 1000;
const COLUMNS = ["When (India time)", "Person", "Email", "Role", "What happened", "Café", "Details", "Action", "Entry"];

// Spreadsheets run a cell that starts like a formula, also when a tab or a space comes first.
const cell = (v) => csvCell(String(v ?? "").replace(/^\s+/, "").replace(/\r/g, " "));
const line = (cells) => `${cells.map(cell).join(",")}\r\n`;
const indiaTime = (at) => new Date(at.getTime() + IST_OFFSET_MIN * 60_000).toISOString().slice(0, 19).replace("T", " ");

async function* csvLines(where, { most, batch }) {
  yield `\uFEFF${line(COLUMNS)}`;
  let after = null, done = 0;
  for (;;) {
    const rows = await prisma.auditLog.findMany({ where, orderBy: newestFirst, take: Math.min(batch, most - done) + 1, ...startAfter(after) });
    const more = rows.length > Math.min(batch, most - done);
    if (more) rows.pop();
    done += rows.length;
    if (rows.length) yield (await readable(rows)).map((r) => line([
      indiaTime(r.at), r.who, r.email, r.role, r.says, r.cafe?.name, r.details.map((d) => `${d.label}: ${d.value}`).join("; "), r.action, r.id,
    ])).join("");
    if (!more) return;
    if (done >= most) { yield line([`Only the newest ${most.toLocaleString("en-IN")} entries fit in one file. Choose fewer days for the rest.`]); return; }
    after = rows.at(-1).id;
  }
}

// The same entries the page shows, as a file that is sent while it is being read, so a long
// log never has to fit into memory. The download itself is written down first.
export async function auditCsv(person, filters, { most = MOST, batch = BATCH } = {}) {
  if (!(await sharedLimit(`audit-csv:${person.id}`, { limit: 20, windowMs: 3_600_000 })).ok) throw new AppError("That's enough downloads for now. Try again in an hour.", 429);
  const where = { AND: [...(await matching(filters)), { createdAt: { lte: new Date() } }] };
  const entries = Math.min(most, await prisma.auditLog.count({ where }));
  const used = Object.fromEntries(["person", "kind", "cafe", "from", "to"].filter((k) => filters[k]).map((k) => [k, filters[k]]));
  await recordAudit({ person, action: "audit.export", meta: { entries, ...used } });

  const lines = csvLines(where, { most, batch }), bytes = new TextEncoder();
  return new ReadableStream({
    async pull(out) {
      const { value, done } = await lines.next();
      if (done) out.close(); else out.enqueue(bytes.encode(value));
    },
    cancel: () => lines.return(),
  });
}
