import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { encryptionEnabled, encryptSecret } from "@/lib/crypto";
import { cafeOrigin } from "@/modules/access/hosts";
import { cleanEmail } from "@/modules/access/password";
import { normaliseRole, platformCan, ROLE_LABEL } from "@/modules/access/rules";
import { checkColour } from "@/modules/branding/variants";
import { salesSummary } from "@/modules/reporting/metrics";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { parseMap } from "@/modules/shared/json";
import { issueInvite } from "@/modules/staff/invitations";
import { sentence, tidy } from "./audit";
import { invoiceState, monthlyTotal, nextRenewal, openAmount, subState } from "./billingRules";
import { missingToOpen, stateOf, SWITCHES, wrong } from "./cafeRules";
import { planUsage } from "./limits";
import { ownerLink } from "./provisioning";
import { publicAddress } from "./settings";
import { like } from "./users";

const PAGE = 25, DAY = 86_400_000;
const sees = (person, area) => platformCan(person.role, area);
const byTenant = (rows, value) => new Map(rows.map((r) => [r.tenantId, value(r)]));

/* -------------------------------- Directory -------------------------------- */
const overdue = () => ({ status: "open", dueAt: { lt: new Date() } });
const paying = { status: { in: ["active", "past_due"] } };
// The same states as subState() gives, plus cafés without a subscription.
const BILLING = {
  trialing: () => ({ subscription: { status: "trialing", OR: [{ trialEndsAt: null }, { trialEndsAt: { gte: new Date() } }] } }),
  trial_over: () => ({ subscription: { status: "trialing", trialEndsAt: { lt: new Date() } } }),
  active: () => ({ subscription: paying, invoices: { none: overdue() } }),
  past_due: () => ({ subscription: paying, invoices: { some: overdue() } }),
  cancelled: () => ({ subscription: { status: "cancelled" } }),
  none: () => ({ subscription: null }),
};
const STATES = { onboarding: { status: { notIn: ["active", "suspended"] } }, active: { status: "active" }, suspended: { status: "suspended" } };
const pick = (map, key) => (Object.hasOwn(map, key ?? "") ? map[key] : null);

const cafeWhere = (person, { q, state, plan, billing }) => {
  const s = text(q, 60);
  return {
    AND: [
      s ? { OR: ["name", "slug", "storeName", "address"].map((field) => ({ [field]: like(s) })) } : {},
      pick(STATES, state) || {},
      plan ? { plan: String(plan) } : {},
      (sees(person, "billing") && pick(BILLING, billing)?.()) || {},
    ],
  };
};

async function lastOrders(ids) {
  const rows = await prisma.order.groupBy({ by: ["tenantId"], where: { tenantId: { in: ids }, status: { not: "cancelled" } }, _max: { createdAt: true } });
  return byTenant(rows, (r) => r._max.createdAt);
}

// Every order ends on the id, so a café never shows up on two pages.
async function pageOfCafes(where, sort, skip) {
  const orderBy = sort === "name" ? [{ name: "asc" }, { id: "asc" }] : [{ createdAt: "desc" }, { id: "asc" }];
  if (sort !== "quiet") return (await prisma.tenant.findMany({ where, orderBy, skip, take: PAGE, select: { id: true } })).map((t) => t.id);
  const all = (await prisma.tenant.findMany({ where, orderBy: { id: "asc" }, select: { id: true } })).map((t) => t.id);
  const last = await lastOrders(all), time = (id) => last.get(id)?.getTime() ?? 0;
  return all.sort((a, b) => time(a) - time(b)).slice(skip, skip + PAGE);
}

const inList = {
  id: true, name: true, slug: true, status: true, plan: true,
  subscription: { select: { status: true, trialEndsAt: true } }, _count: { select: { branches: { where: { archived: false } } } },
};

export async function listCafes(person, filter) {
  const page = wholeNumber(filter.page, { min: 1, max: 10_000, fallback: 1 });
  const where = cafeWhere(person, filter);
  const [total, ids, plans] = await Promise.all([
    prisma.tenant.count({ where }), pageOfCafes(where, filter.sort, (page - 1) * PAGE),
    prisma.plan.findMany({ orderBy: [{ sort: "asc" }, { code: "asc" }], select: { code: true, name: true } }),
  ]);
  const mine = { tenantId: { in: ids } };
  const [cafes, last, unpaid, tickets] = await Promise.all([
    prisma.tenant.findMany({ where: { id: { in: ids } }, select: inList }),
    lastOrders(ids),
    sees(person, "billing") ? prisma.platformInvoice.groupBy({ by: ["tenantId"], where: { ...mine, status: "open" }, _sum: { total: true, paid: true } }) : [],
    sees(person, "support") ? prisma.ticket.groupBy({ by: ["tenantId"], where: { ...mine, status: { not: "closed" } }, _count: { _all: true } }) : [],
  ]);
  const found = new Map(cafes.map((c) => [c.id, c])), names = new Map(plans.map((p) => [p.code, p.name]));
  const owed = byTenant(unpaid, (r) => ((r._sum.total || 0) - (r._sum.paid || 0)) * 100), open = byTenant(tickets, (r) => r._count._all);
  return {
    total, page, pages: Math.max(1, Math.ceil(total / PAGE)), plans,
    rows: ids.map((id) => found.get(id)).filter(Boolean).map((c) => ({
      id: c.id, name: c.name, slug: c.slug, state: stateOf(c.status), outlets: c._count.branches, plan: names.get(c.plan) || c.plan,
      billing: c.subscription ? subState(c.subscription, false) : "none", trialEndsAt: c.subscription?.trialEndsAt || null,
      lastOrderAt: last.get(c.id) || null,
      ...(sees(person, "billing") ? { unpaidPaise: owed.get(c.id) || 0 } : {}), ...(sees(person, "support") ? { tickets: open.get(c.id) || 0 } : {}),
    })),
  };
}

/* ---------------------------------- One café ---------------------------------- */
const cafeOr404 = async (db, id) => {
  const cafe = await db.tenant.findUnique({ where: { id: String(id) } });
  if (!cafe) throw notFound("That café");
  return cafe;
};
const personal = { id: true, name: true, email: true, role: true, staffStatus: true, lastSeenAt: true };
const isOwner = { role: { in: ["owner", "admin"] } };
const openLink = (userIds) => ({ userId: { in: userIds }, usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } });

// The owner who matters most: one who works here, or else one who was invited.
async function ownerOf(db, tenantId) {
  const owners = await db.user.findMany({ where: { tenantId, ...isOwner, staffStatus: { not: "disabled" } }, orderBy: { createdAt: "asc" }, select: personal });
  const owner = owners.find((o) => o.staffStatus === "active") || owners[0];
  if (!owner) return null;
  const link = await db.staffInvite.findFirst({ where: openLink([owner.id]), select: { expiresAt: true } });
  return { id: owner.id, name: owner.name || owner.email, email: owner.email, status: owner.staffStatus, linkUntil: link?.expiresAt || null };
}

const readiness = async (db, tenantId) => {
  const [outlets, dishes, owner] = await Promise.all([
    db.branch.count({ where: { tenantId, archived: false } }), db.item.count({ where: { tenantId, live: true } }), ownerOf(db, tenantId),
  ]);
  return { outlets, dishes, owner };
};

// How the last suspension came about. The reason is also what the café may be told.
const lastSuspension = (db, tenantId) =>
  db.auditLog.findFirst({ where: { tenantId, action: "tenant.suspend" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { meta: true, createdAt: true } });

export async function cafeOverview(person, id, host) {
  const cafe = await cafeOr404(prisma, id), tenantId = cafe.id, now = new Date(), state = stateOf(cafe.status);
  const invoices = { tenantId, status: "open" }, late = { ...invoices, dueAt: { lt: now } }, tickets = { tenantId, status: { not: "closed" } };
  const [ready, sales, last, sub, unpaid, open, lateTickets, stop] = await Promise.all([
    readiness(prisma, tenantId),
    sees(person, "analytics") ? salesSummary({ tenantId, from: new Date(now - 30 * DAY), to: now }) : null,
    lastOrders([tenantId]),
    prisma.subscription.findUnique({ where: { tenantId }, select: { status: true, trialEndsAt: true } }),
    sees(person, "billing") ? prisma.platformInvoice.aggregate({ where: late, _sum: { total: true, paid: true }, _min: { dueAt: true } }) : null,
    sees(person, "support") ? prisma.ticket.count({ where: tickets }) : 0,
    sees(person, "support") ? prisma.ticket.count({ where: { tenantId, status: "open", dueAt: { lt: now } } }) : 0, // only what waits for us can be late
    state === "suspended" ? lastSuspension(prisma, tenantId) : null,
  ]);
  return {
    id: cafe.id, name: cafe.name, state, address: cafe.address || "", url: cafeOrigin(cafe.slug, host), since: cafe.createdAt, openedAt: cafe.onboardedAt,
    phone: cafe.contactPhone || "", email: cafe.contactEmail || "", brandHex: cafe.brandHex, darkHex: cafe.darkHex, storeName: cafe.storeName || "",
    switches: Object.fromEntries(SWITCHES.map((s) => [s.key, cafe[s.key]])),
    ai: { model: cafe.aiModel || "", baseUrl: cafe.aiBaseUrl || "", keySet: !!cafe.aiApiKey }, rev: cafe.settingsRev,
    ...ready, owner: ready.owner && { ...ready.owner, email: sees(person, "users") ? ready.owner.email : "" }, missing: state === "onboarding" ? missingToOpen(ready) : [],
    sales, lastOrderAt: last.get(tenantId) || null, trialEndsAt: sub?.status === "trialing" ? sub.trialEndsAt : null,
    stopped: stop && { at: stop.createdAt, reason: text(parseMap(stop.meta).reason, 300) },
    ...(unpaid ? { unpaid: { overduePaise: ((unpaid._sum.total || 0) - (unpaid._sum.paid || 0)) * 100, since: unpaid._min.dueAt } } : {}),
    ...(sees(person, "support") ? { tickets: { open, late: lateTickets } } : {}),
  };
}

/* ---------------------------- The tabs of one café ---------------------------- */
async function outlets({ id }) {
  const rows = await prisma.branch.findMany({
    where: { tenantId: id }, orderBy: [{ archived: "asc" }, { sort: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, address: true, phone: true, status: true, archived: true, _count: { select: { tables: { where: { active: true } } } } },
  });
  const last = await prisma.order.groupBy({ by: ["branchId"], where: { tenantId: id, status: { not: "cancelled" } }, _max: { createdAt: true } });
  const at = new Map(last.map((r) => [r.branchId, r._max.createdAt]));
  return { rows: rows.map(({ _count, ...b }) => ({ ...b, tables: _count.tables, lastOrderAt: at.get(b.id) || null })) };
}

async function team({ id }) {
  const [rows, cashiers] = await Promise.all([
    prisma.user.findMany({ where: { tenantId: id, role: { in: ["owner", "admin", "manager", "staff"] } }, orderBy: { createdAt: "asc" }, select: personal }),
    prisma.user.count({ where: { tenantId: id, role: "cashier", staffStatus: { not: "disabled" } } }),
  ]);
  const links = await prisma.staffInvite.findMany({ where: openLink(rows.map((r) => r.id)), select: { userId: true, expiresAt: true } });
  const until = new Map(links.map((l) => [l.userId, l.expiresAt]));
  const shaped = rows.map((u) => ({
    id: u.id, name: u.name || "", email: u.email, owner: normaliseRole(u.role) === "owner", role: ROLE_LABEL[normaliseRole(u.role)],
    status: u.staffStatus, lastSeenAt: u.lastSeenAt, linkUntil: until.get(u.id) || null,
  }));
  return { rows: shaped.sort((a, b) => b.owner - a.owner), cashiers };
}

const asInvoice = (i) => ({ id: i.id, no: i.no, state: invoiceState(i), total: i.total, open: openAmount(i), dueAt: i.dueAt, from: i.periodStart, to: i.periodEnd });

// What the café pays, and whether it pays late, is for people with the billing right.
// Everybody else sees the plan and how much of it is used.
async function plan({ id }, person) {
  const billing = sees(person, "billing");
  const [usage, sub, late, invoices] = await Promise.all([
    planUsage(id), prisma.subscription.findUnique({ where: { tenantId: id } }),
    billing ? prisma.platformInvoice.count({ where: { tenantId: id, ...overdue() } }) : 0,
    billing ? prisma.platformInvoice.findMany({ where: { tenantId: id }, orderBy: [{ issuedAt: "desc" }, { id: "desc" }], take: 24 }) : null,
  ]);
  return {
    usage,
    subscription: sub && {
      state: subState(sub, late > 0), cycle: sub.cycle, trialEndsAt: sub.trialEndsAt, renews: nextRenewal(sub), cancelledAt: sub.cancelledAt,
      ...(billing ? { monthly: monthlyTotal(sub) } : {}),
    },
    ...(invoices ? { invoices: invoices.map(asInvoice) } : {}),
  };
}

const support = async ({ id }) => ({
  rows: await prisma.ticket.findMany({
    where: { tenantId: id }, orderBy: [{ closedAt: { sort: "desc", nulls: "first" } }, { updatedAt: "desc" }], take: 50,
    select: { id: true, no: true, subject: true, status: true, dueAt: true, closedAt: true, createdAt: true },
  }),
});

// What these changes say, after somebody's name. Everything else is worded in ./audit.
const FIELD_NAMES = {
  name: "the name", storeName: "the name on receipts", address: "the address", contactPhone: "the phone number", contactEmail: "the email address",
  brandHex: "the main colour", darkHex: "the heading colour",
};
const SAYS = {
  "tenant.open": () => "opened the café for guests",
  "tenant.suspend": (m) => `suspended the café${m.reason ? `: ${m.reason}` : ""}`,
  "tenant.resume": () => "brought the café back",
  "tenant.update": (m) => `changed ${(m.changed || []).map((k) => FIELD_NAMES[k] || k).join(", ")}`,
  "tenant.switches": (m) => `switched ${SWITCHES.filter((s) => s.key in (m.now || {})).map((s) => `${s.label} ${m.now[s.key] ? "on" : "off"}`).join(", ")}`,
  "tenant.owner_link": () => "made a sign-in link for the owner",
  "lead.won": () => "turned the lead into this café",
};

// What our own team did for this café, the newest first, 30 at a time.
async function activity({ id, slug }, person, before) {
  const from = before ? await prisma.auditLog.findFirst({ where: { id: String(before), tenantId: id }, select: { id: true } }) : null;
  const rows = await prisma.auditLog.findMany({
    where: { tenantId: id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 31, ...(from ? { cursor: { id: from.id }, skip: 1 } : {}),
    select: { id: true, action: true, target: true, actorId: true, actorEmail: true, meta: true, createdAt: true },
  });
  const shown = rows.slice(0, 30);
  const people = await prisma.user.findMany({ where: { id: { in: shown.map((r) => r.actorId).filter(Boolean) } }, select: { id: true, name: true } });
  const names = new Map(people.map((p) => [p.id, p.name]));
  return {
    rows: shown.map((r) => ({
      id: r.id, at: r.createdAt, by: names.get(r.actorId) || (r.actorEmail ? tidy(r.actorEmail) : "Cravely"),
      says: SAYS[r.action]?.(parseMap(r.meta)) || sentence(r.action, { it: r.target === slug ? "the café" : r.target || "" }),
    })),
    next: rows.length > 30 ? shown[29].id : null,
  };
}

const PARTS = { outlets: ["cafes", outlets], team: ["users", team], plan: ["cafes", plan], support: ["support", support], activity: ["audit", activity] };

// One tab. Each has its own right, so opening a café never shows more than the role allows.
export async function cafePart(person, id, part, before) {
  if (!Object.hasOwn(PARTS, part)) throw notFound("That page");
  const [area, load] = PARTS[part];
  if (!sees(person, area)) throw new AppError("Your role doesn't allow that.", 403);
  return load(await cafeOr404(prisma, id), person, before);
}

/* --------------------------------- Changes --------------------------------- */
const stale = () => new AppError("This café changed while you were looking at it. Check it and try again.", 409, { reason: "stale" });

// Saves on the revision the person was looking at. The café's own settings count up the same
// number, so neither side can quietly undo the other.
async function save(tx, cafe, rev, data) {
  const seen = { id: cafe.id, settingsRev: wholeNumber(rev, { fallback: -1 }) };
  const done = await tx.tenant.updateMany({ where: seen, data: { ...data, settingsRev: { increment: 1 } } });
  if (!done.count) throw stale();
}

export const editDetails = (person, id, body) => prisma.$transaction(async (tx) => {
  const cafe = await cafeOr404(tx, id);
  const name = text(body.name, 80);
  const next = {
    name, storeName: text(body.storeName, 80) || name, address: text(body.address, 160) || null,
    contactPhone: text(body.phone, 24) || null, contactEmail: text(body.email, 190) ? cleanEmail(body.email) : null,
  };
  if (!next.name) throw wrong("name", "Enter the café's name.");
  if (text(body.email) && !next.contactEmail) throw wrong("email", "Enter a valid email address.");
  if (next.contactPhone && !/^\+?[\d ()-]{7,24}$/.test(next.contactPhone)) throw wrong("phone", "Check the phone number.");
  for (const key of ["brandHex", "darkHex"]) {
    if (body[key] === cafe[key]) continue; // an older colour may stay as it is
    const colour = checkColour(body[key]);
    if (!colour.ok) throw wrong(key, colour.error);
    next[key] = colour.value;
  }
  const changed = Object.keys(next).filter((k) => (next[k] || "") !== (cafe[k] || ""));
  if (!changed.length) return { rev: cafe.settingsRev };
  await save(tx, cafe, body.rev, next);
  await recordAudit({ tx, person, action: "tenant.update", target: cafe.slug, tenantId: cafe.id, meta: { changed } });
  return { rev: cafe.settingsRev + 1 };
});

const sameServer = (a, b) => { try { return new URL(a).origin === new URL(b).origin; } catch { return false; } };

// The café's own AI account, or null when nothing about it was sent. The key can be written
// but never read back, and it never goes to another server than the one it was given for.
async function ownAi(cafe, ai) {
  if (!ai || typeof ai !== "object") return null;
  if (ai.own !== true) return cafe.aiApiKey || cafe.aiModel || cafe.aiBaseUrl ? { aiApiKey: null, aiModel: null, aiBaseUrl: null } : null;
  const key = text(ai.apiKey, 400), model = text(ai.model, 120);
  if (!model) throw wrong("model", "Enter the model's name.");
  if (key && !/^[\x21-\x7e]{8,}$/.test(key)) throw wrong("apiKey", "That doesn't look like a key. Copy it again, without spaces.");
  const aiBaseUrl = await publicAddress(ai.baseUrl);
  if (!key && !(cafe.aiApiKey && sameServer(aiBaseUrl, cafe.aiBaseUrl))) throw wrong("apiKey", "Enter the key for this provider.");
  if (key && process.env.NODE_ENV === "production" && !encryptionEnabled()) {
    throw new AppError("This server can't keep a key safely yet. Ask a developer to set KEY_ENCRYPTION_KEY first.", 409);
  }
  const next = { aiModel: model, aiBaseUrl, ...(key ? { aiApiKey: encryptSecret(key) } : {}) };
  return key || model !== cafe.aiModel || aiBaseUrl !== cafe.aiBaseUrl ? next : null;
}

export async function saveSwitches(person, id, body) {
  const before = await cafeOr404(prisma, id);
  const ai = await ownAi(before, body.ai); // looks up the address, so it stays out of the transaction
  return prisma.$transaction(async (tx) => {
    const cafe = await cafeOr404(tx, id);
    const now = {};
    for (const { key } of SWITCHES) if (typeof body.switches?.[key] === "boolean" && body.switches[key] !== cafe[key]) now[key] = body.switches[key];
    if (!Object.keys(now).length && !ai) return { rev: cafe.settingsRev };
    await save(tx, cafe, body.rev, { ...now, ...ai });
    const entry = { tx, person, target: cafe.slug, tenantId: cafe.id };
    if (Object.keys(now).length) await recordAudit({ ...entry, action: "tenant.switches", meta: { now } });
    if (ai) await recordAudit({ ...entry, action: "tenant.ai_config", meta: { changed: Object.keys(ai), own: !!ai.aiModel } });
    return { rev: cafe.settingsRev + 1 };
  });
}

const MOVES = {
  // A café opens when guests can really order there. The first time is remembered.
  async open(tx, cafe) {
    if (stateOf(cafe.status) !== "onboarding") return null;
    const missing = missingToOpen(await readiness(tx, cafe.id));
    if (missing.length) throw new AppError(`Not ready yet. ${missing.join(" ")}`, 409, { missing });
    return { status: "active", data: { onboardedAt: cafe.onboardedAt || new Date() }, action: "tenant.open" };
  },
  // Counts at once: the café's state is read again for every page and every request.
  async suspend(tx, cafe, body) {
    if (cafe.status === "suspended") return null;
    const reason = text(body.reason, 300);
    if (!reason) throw wrong("reason", "Say why, in a few words. The café's owner may ask.");
    return { status: "suspended", action: "tenant.suspend", meta: { reason, from: stateOf(cafe.status) } };
  },
  // Back to what it was, so a café that never opened doesn't open by accident.
  async resume(tx, cafe) {
    if (cafe.status !== "suspended") return null;
    const from = parseMap((await lastSuspension(tx, cafe.id))?.meta).from;
    return { status: from === "onboarding" ? from : "active", action: "tenant.resume" };
  },
};

export const changeState = (person, id, body) => prisma.$transaction(async (tx) => {
  if (!Object.hasOwn(MOVES, body.move ?? "")) throw new AppError("Choose what to do.");
  const cafe = await cafeOr404(tx, id);
  const step = await MOVES[body.move](tx, cafe, body);
  // Somebody was faster: either before this was read, or in the moment since.
  const done = step && (await tx.tenant.updateMany({ where: { id: cafe.id, status: cafe.status }, data: { status: step.status, ...step.data } })).count;
  if (!done) throw stale();
  await recordAudit({ tx, person, action: step.action, target: cafe.slug, tenantId: cafe.id, meta: { ...step.meta, to: step.status } });
  return { state: stateOf(step.status) };
});

// A new link for an owner: to join, or after forgetting the password. Until they have joined,
// a mistyped name or email address can be put right here.
export async function newOwnerLink(person, id, body, host) {
  return prisma.$transaction(async (tx) => {
    const cafe = await cafeOr404(tx, id);
    const owner = await tx.user.findFirst({ where: { id: String(body.userId || ""), tenantId: cafe.id, ...isOwner }, select: personal });
    if (!owner) throw notFound("That owner");
    if (!["invited", "active"].includes(owner.staffStatus)) throw new AppError("This account is switched off, so it can't get a link.", 409);

    const email = body.email === undefined ? owner.email : cleanEmail(body.email), name = text(body.name, 80) || owner.name;
    if (!email) throw wrong("email", "Enter a valid email address.");
    const corrected = email !== owner.email || name !== owner.name;
    if (corrected) {
      if (owner.staffStatus !== "invited") throw new AppError("The owner has already joined and can change their own details.", 409);
      if (email !== owner.email && (await tx.user.count({ where: { tenantId: cafe.id, email } }))) {
        throw wrong("email", "Someone at this café already uses that email address.", 409);
      }
      await tx.user.update({ where: { id: owner.id }, data: { email, name } });
    }
    const token = await issueInvite(tx, { userId: owner.id, createdBy: person.id });
    await recordAudit({ tx, person, action: "tenant.owner_link", target: cafe.slug, tenantId: cafe.id, meta: { corrected } });
    return { name: name || email, joined: owner.staffStatus === "active", link: ownerLink(cafe.slug, host, token) };
  });
}
