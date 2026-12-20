import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { sharedLimit } from "@/lib/rateLimit";
import { PLATFORM_ROLES, platformCan } from "@/modules/access/rules";
import { logActivity } from "@/modules/activity/service";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { withIdempotency } from "@/modules/shared/idempotency";
import { changed, dueFrom, MOVES, PRIORITIES, RISK_MS, STATES, TEXT_MAX, TOPICS } from "./supportRules";

// Conversations between a café and our support team, from both sides. Whatever a café is
// given comes from a query that asks for public messages only.

const PAGE = 30;
const US = "Cravely support"; // how our team signs towards a café
const OLDEST = [{ createdAt: "asc" }, { id: "asc" }];
const LAST = { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: { body: true, internal: true, createdAt: true } };
const NOT_CLOSED = { status: { not: "closed" } };
// Our people who may answer.
const TEAM = { role: "superadmin", tenantId: null, staffStatus: "active", platformRole: { in: PLATFORM_ROLES.filter((r) => platformCan(r, "support", true)) } };

const label = (t) => `#${t.no} ${t.subject}`;
const has = (words) => ({ contains: words, mode: "insensitive" });
const once = (operation, tenantId, actorKey, key, payload) => ({ tenantId, scope: "support", actorKey, operation, key: text(key, 64), payload });
const row = ({ messages: [last], ...t }) => ({ ...t, last: `${last.internal ? "Note: " : ""}${last.body}`.slice(0, 160), lastAt: last.createdAt });

// One page of one view, with the size of every view. A page that emptied meanwhile turns
// into the last one that still has something.
async function pages(views, { tab, page: asked }, { filter = {}, select, orderBy }) {
  const names = Object.keys(views), view = Object.hasOwn(views, tab) ? tab : names[0];
  const sizes = await Promise.all(names.map((n) => prisma.ticket.count({ where: { AND: [filter, views[n]] } })));
  const counts = Object.fromEntries(names.map((n, i) => [n, sizes[i]]));
  const page = Math.min(wholeNumber(asked, { min: 1, max: 100_000, fallback: 1 }), Math.max(1, Math.ceil(counts[view] / PAGE)));
  const rows = await prisma.ticket.findMany({
    where: { AND: [filter, views[view]] }, select, skip: (page - 1) * PAGE, take: PAGE,
    orderBy: view === "closed" ? [{ closedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }] : orderBy,
  });
  return { rows: rows.map(row), counts, total: counts[view], page, size: PAGE };
}

async function find(db, where) {
  const ticket = await db.ticket.findFirst({ where });
  if (!ticket) throw notFound("That conversation");
  return ticket;
}

function seenVersion(body) {
  const version = wholeNumber(body.version, { min: 1 });
  if (version === null) throw new AppError("Open the conversation again, then try once more.");
  return version;
}

// The change only lands on the version it was made for.
async function save(tx, ticket, data) {
  const { count } = await tx.ticket.updateMany({ where: { id: ticket.id, version: ticket.version }, data: { ...data, version: { increment: 1 } } });
  if (!count) throw new AppError("Someone else just changed this conversation. Read the latest, then try again.", 409);
}

function opening(body) {
  if (!Object.hasOwn(TOPICS, body.about)) throw new AppError("Choose what it is about.");
  if (!Object.hasOwn(PRIORITIES, body.priority)) throw new AppError("Choose how urgent it is.");
  const subject = text(body.subject, 100), words = text(body.body, TEXT_MAX), { short } = TOPICS[body.about];
  if (!subject) throw new AppError("Give it a subject.");
  if (!words) throw new AppError("Write your message first.");
  return { subject: short ? `${short}: ${subject}` : subject, priority: body.priority, body: words };
}

const start = (tx, { tenantId, who, side, words, handledBy }) => tx.ticket.create({
  data: {
    tenantId, subject: words.subject, priority: words.priority, openedBy: who.name, dueAt: dueFrom(new Date(), words.priority), ...handledBy,
    messages: { create: { author: who.name, authorId: who.id, side, body: words.body } },
  },
  select: { id: true, no: true },
});

/* ---------------------------------- Our side ---------------------------------- */

export function queue(person, q, now = new Date()) {
  const words = text(q.q, 80), number = /^#?(\d{1,9})$/.exec(words)?.[1];
  return pages({
    open: NOT_CLOSED,
    mine: { ...NOT_CLOSED, assigneeId: person.id },
    waiting: { status: "awaiting_cafe" },
    risk: { status: "open", dueAt: { lte: new Date(now.getTime() + RISK_MS) } },
    closed: { status: "closed" },
  }, q, {
    filter: {
      ...(Object.hasOwn(PRIORITIES, q.priority) ? { priority: q.priority } : {}),
      ...(q.owner ? { assigneeId: q.owner === "none" ? null : q.owner } : {}),
      ...(q.cafe ? { tenantId: q.cafe } : {}),
      ...(words ? { OR: [{ subject: has(words) }, { tenant: { name: has(words) } }, ...(number ? [{ no: Number(number) }] : [])] } : {}),
    },
    select: { id: true, no: true, subject: true, priority: true, status: true, assignee: true, dueAt: true, closedAt: true, tenant: { select: { name: true } }, messages: { where: { kind: "message" }, ...LAST } },
    orderBy: [{ status: "desc" }, { dueAt: "asc" }, { id: "asc" }], // "open" sorts before "awaiting_cafe"
  });
}

export async function choices() {
  const [cafes, team] = await Promise.all([
    prisma.tenant.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.user.findMany({ where: TEAM, select: { id: true, name: true, email: true }, orderBy: [{ name: "asc" }, { email: "asc" }] }),
  ]);
  return { cafes, team: team.map((u) => ({ id: u.id, name: u.name || u.email })) };
}

export async function conversation(id) {
  const t = await prisma.ticket.findUnique({
    where: { id },
    select: {
      id: true, no: true, subject: true, priority: true, status: true, openedBy: true, assigneeId: true, assignee: true, dueAt: true, version: true, createdAt: true, closedAt: true,
      tenant: { select: { id: true, name: true, status: true, plan: true, contactPhone: true, contactEmail: true, subscription: { select: { planCode: true } } } },
      messages: { orderBy: OLDEST, select: { id: true, author: true, side: true, kind: true, internal: true, body: true, createdAt: true } },
    },
  });
  if (!t) throw notFound("That conversation");
  const { tenant: { subscription, ...cafe }, ...rest } = t;
  const code = subscription?.planCode || cafe.plan;
  const plan = await prisma.plan.findUnique({ where: { code }, select: { name: true } });
  return { ...rest, cafe: { ...cafe, plan: plan?.name || code } };
}

export async function openForCafe(person, body) {
  const words = opening(body);
  const cafe = await prisma.tenant.findUnique({ where: { id: text(body.tenantId, 40) }, select: { id: true } });
  if (!cafe) throw notFound("That café");
  return withIdempotency(once("open", cafe.id, person.id, body.key, words), async (tx) => {
    const ticket = await start(tx, { tenantId: cafe.id, who: person, side: "platform", words, handledBy: { assigneeId: person.id, assignee: person.name } });
    await recordAudit({ person, tx, action: "support.open", target: label({ ...ticket, ...words }), tenantId: cafe.id, meta: { ticketId: ticket.id, priority: words.priority } });
    return ticket;
  });
}

// A reply goes to the café and makes it their turn, also when the conversation was closed.
// An internal note changes nothing but the version, so a colleague writing at the same
// moment is told to read it first.
export async function answer(person, id, body) {
  const words = text(body.body, TEXT_MAX), internal = body.internal === true, version = seenVersion(body);
  if (!words) throw new AppError(internal ? "Write the note first." : "Write your reply first.");
  const { tenantId } = await find(prisma, { id });
  return withIdempotency(once(`answer:${id}`, tenantId, person.id, body.key, { words, internal }), async (tx) => {
    const ticket = await find(tx, { id });
    await save(tx, { id, version }, internal ? {} : changed(ticket, { status: "awaiting_cafe" }));
    const message = await tx.ticketMessage.create({ data: { ticketId: id, author: person.name, authorId: person.id, side: "platform", internal, body: words }, select: { id: true } });
    await recordAudit({ person, tx, action: internal ? "support.note" : "support.reply", target: label(ticket), tenantId, meta: { ticketId: id, messageId: message.id } });
    return message;
  });
}

// One change by hand: { status } or { priority } or { assigneeId }. `line` follows the
// person's name in the conversation; only closing and opening again concern the café.
async function planned(tx, person, ticket, body) {
  if (body.status !== undefined) {
    if (!Object.hasOwn(STATES, body.status)) throw new AppError("Choose a state from the list.");
    if (!MOVES[ticket.status].includes(body.status)) throw new AppError("That has already changed. Read the latest first.", 409);
    const step = body.status === "closed" ? { action: "support.close", line: "closed this", internal: false }
      : ticket.status === "closed" ? { action: "support.reopen", line: "opened this again", internal: false }
      : body.status === "open" ? { action: "support.ours", line: "marked this as ours to answer" }
      : { action: "support.wait", line: "marked this as waiting for the café" };
    return { ...step, data: changed(ticket, body), meta: { from: ticket.status, to: body.status } };
  }
  if (body.priority !== undefined) {
    if (!Object.hasOwn(PRIORITIES, body.priority)) throw new AppError("Choose a priority from the list.");
    const line = `changed the priority from ${PRIORITIES[ticket.priority].label} to ${PRIORITIES[body.priority].label}`;
    return { action: "support.priority", line, data: changed(ticket, { priority: body.priority }), meta: { from: ticket.priority, to: body.priority } };
  }
  if (body.assigneeId !== undefined) {
    const to = body.assigneeId ? await tx.user.findFirst({ where: { ...TEAM, id: String(body.assigneeId) }, select: { id: true, name: true, email: true } }) : null;
    if (body.assigneeId && !to) throw new AppError("Choose someone who can answer support.");
    const name = to && (to.name || to.email);
    const line = !to ? "left this for anyone to take" : to.id === person.id ? "took this" : `gave this to ${name}`;
    return { action: "support.assign", line, data: { assigneeId: to?.id || null, assignee: name }, meta: { from: ticket.assignee, to: name } };
  }
  throw new AppError("There is nothing to change.");
}

export function change(person, id, body) {
  const version = seenVersion(body);
  return prisma.$transaction(async (tx) => {
    const ticket = await find(tx, { id });
    const { action, line, internal = true, data, meta } = await planned(tx, person, ticket, body);
    await save(tx, { id, version }, data);
    await tx.ticketMessage.create({ data: { ticketId: id, author: person.name, authorId: person.id, side: "platform", kind: "event", internal, body: line } });
    await recordAudit({ person, tx, action, target: label(ticket), tenantId: ticket.tenantId, meta: { ticketId: id, ...meta } });
  });
}

/* --------------------------------- The café's side --------------------------------- */

export const cafeList = (gate, q) => pages({ open: NOT_CLOSED, closed: { status: "closed" } }, q, {
  filter: { tenantId: gate.tenantId },
  select: { id: true, no: true, subject: true, status: true, closedAt: true, messages: { where: { kind: "message", internal: false }, ...LAST } },
  orderBy: [{ status: "asc" }, { createdAt: "desc" }, { id: "asc" }], // theirs to answer first
});

// `version` counts what the café can see. Our own number also moves with internal notes,
// and a café must neither notice those nor be refused because of them.
export async function cafeConversation(gate, id) {
  const t = await prisma.ticket.findFirst({
    where: { id, tenantId: gate.tenantId },
    select: {
      id: true, no: true, subject: true, status: true, createdAt: true, closedAt: true,
      messages: { where: { internal: false }, orderBy: OLDEST, select: { id: true, author: true, side: true, kind: true, body: true, createdAt: true } },
    },
  });
  if (!t) throw notFound("That conversation");
  return { ...t, version: t.messages.length, messages: t.messages.map((m) => (m.side === "platform" ? { ...m, author: US } : m)) };
}

async function cafeTicket(tx, gate, id, version) {
  await tx.$queryRaw`SELECT "id" FROM "Ticket" WHERE "id" = ${id} AND "tenantId" = ${gate.tenantId} FOR UPDATE`;
  const ticket = await find(tx, { id, tenantId: gate.tenantId });
  if ((await tx.ticketMessage.count({ where: { ticketId: id, internal: false } })) !== version) throw new AppError("There is something new in this conversation. Read it, then try again.", 409);
  return ticket;
}

const cafeSays = (tx, gate, ticketId, entry) =>
  tx.ticketMessage.create({ data: { ticketId, author: gate.staff.name, authorId: gate.staff.id, side: "cafe", ...entry }, select: { id: true } });

export async function cafeOpen(gate, body) {
  const words = opening(body);
  if (!(await sharedLimit(`support:${gate.tenantId}`, { limit: 20, windowMs: 3_600_000 })).ok) throw new AppError("That is a lot of new conversations. Please add to one you already have.", 429);
  return withIdempotency(once("open", gate.tenantId, gate.staff.id, body.key, words), async (tx) => {
    const ticket = await start(tx, { tenantId: gate.tenantId, who: gate.staff, side: "cafe", words });
    await logActivity({ gate, tx, action: "support.open", target: label({ ...ticket, ...words }) });
    return ticket;
  });
}

export function cafeAnswer(gate, id, body) {
  const words = text(body.body, TEXT_MAX), version = seenVersion(body);
  if (!words) throw new AppError("Write your message first.");
  return withIdempotency(once(`answer:${id}`, gate.tenantId, gate.staff.id, body.key, words), async (tx) => {
    const ticket = await cafeTicket(tx, gate, id, version);
    await save(tx, ticket, changed(ticket, { status: "open" }));
    const message = await cafeSays(tx, gate, id, { body: words });
    await logActivity({ gate, tx, action: "support.reply", target: label(ticket) });
    return message;
  });
}

// The café may close a conversation, and open a closed one again.
export function cafeChange(gate, id, body) {
  const version = seenVersion(body);
  return prisma.$transaction(async (tx) => {
    const ticket = await cafeTicket(tx, gate, id, version);
    const closing = body.status === "closed";
    if (!closing && body.status !== "open") throw new AppError("You can close a conversation or open it again.");
    if (closing === (ticket.status === "closed")) throw new AppError("That has already changed. Read the latest first.", 409);
    await save(tx, ticket, changed(ticket, { status: body.status }));
    await cafeSays(tx, gate, id, { kind: "event", body: closing ? "closed this" : "opened this again" });
    await logActivity({ gate, tx, action: closing ? "support.close" : "support.reopen", target: label(ticket) });
  });
}
