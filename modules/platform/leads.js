import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { cleanEmail } from "@/modules/access/password";
import { PLATFORM_ROLES, platformCan } from "@/modules/access/rules";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { fingerprint } from "@/modules/shared/idempotency";
import { parseMap } from "@/modules/shared/json";
import { withLock } from "@/modules/shared/live";
import { addDays, dayRange, isDateStr, shortDay, todayIst } from "@/modules/shared/time";
import { CONSENT, OPEN_STAGES, readContact, SOURCES, STAGES, stageLabel } from "./leadRules";
import { contact, contactMatch, like } from "./users";

const PAGE = 25;
const CAN_OWN = PLATFORM_ROLES.filter((role) => platformCan(role, "leads", true));
const sellers = { role: "superadmin", staffStatus: "active", platformRole: { in: CAN_OWN } };
const nameOf = (u) => u.name || u.email;

// One line in a lead's history. Lines are only ever added, so the history can be trusted.
const log = (tx, person, leadId, kind, body) =>
  tx.leadNote.create({ data: { leadId, kind, body, author: person.name || person.email, authorId: person.id } });

/* --------------------------------- Reading --------------------------------- */
const full = (person) => platformCan(person.role, "leads", true);
const searched = (person, q) => {
  const s = text(q, 60);
  return s ? { OR: [{ cafe: like(s) }, { name: like(s) }, { city: like(s) }, ...contactMatch(s, full(person))] } : {};
};
const ownedBy = (who, me) => (who === "me" ? { assigneeId: me } : who === "nobody" ? { assigneeId: null } : who ? { assigneeId: String(who) } : {});

// One view of the pipeline. Whoever is due to be called comes first, the longest overdue on
// top, and after them whatever moved last.
export async function leadBoard(person, { stage, q, who, page: wanted }) {
  const page = wholeNumber(wanted, { min: 1, max: 10_000, fallback: 1 }), skip = (page - 1) * PAGE;
  const chosen = { AND: [searched(person, q), ownedBy(who, person.id)] };
  const where = { AND: [chosen, { stage: Object.hasOwn(STAGES, stage ?? "") ? stage : { in: OPEN_STAGES } }] };
  const tomorrow = dayRange(todayIst()).to;
  const due = { AND: [where, { stage: { in: OPEN_STAGES }, remindAt: { lt: tomorrow } }] };
  const rest = { AND: [where, { OR: [{ stage: { notIn: OPEN_STAGES } }, { remindAt: null }, { remindAt: { gte: tomorrow } }] }] };

  const [dueCount, restCount, perStage, people, old] = await Promise.all([
    prisma.lead.count({ where: due }),
    prisma.lead.count({ where: rest }),
    prisma.lead.groupBy({ by: ["stage"], where: chosen, _count: { _all: true } }),
    assignable(),
    full(person) ? oldEnquiries() : [],
  ]);
  const select = { id: true, cafe: true, name: true, city: true, stage: true, nextStep: true, remindAt: true, assignee: true };
  const first = await prisma.lead.findMany({ where: due, select, orderBy: [{ remindAt: "asc" }, { id: "asc" }], skip, take: PAGE });
  const then = first.length === PAGE ? [] : await prisma.lead.findMany({
    where: rest, select, orderBy: [{ updatedAt: "desc" }, { id: "asc" }], skip: Math.max(0, skip - dueCount), take: PAGE - first.length,
  });
  const counts = Object.fromEntries(Object.keys(STAGES).map((s) => [s, perStage.find((r) => r.stage === s)?._count._all || 0]));
  return {
    rows: [...first, ...then], page, pages: Math.max(1, Math.ceil((dueCount + restCount) / PAGE)), due: dueCount,
    counts: { ...counts, open: OPEN_STAGES.reduce((sum, s) => sum + counts[s], 0) }, people, old: old.length,
  };
}

// Who a lead can be given to: active people on the platform team who may work on leads.
async function assignable() {
  const people = await prisma.user.findMany({ where: sellers, orderBy: [{ name: "asc" }, { email: "asc" }], select: { id: true, name: true, email: true } });
  return people.map((u) => ({ id: u.id, name: nameOf(u) }));
}

// One lead with its history. Whoever may only look sees just enough of a contact to recognise it.
export async function leadOf(person, id) {
  const lead = await prisma.lead.findUnique({ where: { id: String(id) }, include: { notes: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200 } } });
  if (!lead) throw notFound("That lead");
  const { sourceRef, ...rest } = lead;
  return { ...rest, ...contact(lead, full(person)), people: await assignable() };
}

/* --------------------------------- Changes --------------------------------- */
const stale = () => new AppError("Someone else just changed this lead. Check it and try again.", 409, { reason: "stale" });
const WON = "This lead already became a café, so it stays as it is.";

const CHANGES = {
  async assign(tx, lead, body) {
    const id = text(body.assigneeId, 60) || null;
    const to = id && (await tx.user.findFirst({ where: { id, ...sellers }, select: { id: true, name: true, email: true } }));
    if (id && !to) throw new AppError("That person can't take leads any more. Choose someone else.");
    if (id === lead.assigneeId) return null;
    return { data: { assigneeId: id, assignee: to ? nameOf(to) : null }, says: to ? `Given to ${nameOf(to)}` : "Given back, nobody has it now", meta: { to: id } };
  },

  async stage(tx, lead, body) {
    const { stage } = body, reason = text(body.reason, 300);
    if (stage === "won") throw new AppError("A lead is won when its café is set up. Use “Set up this café”.");
    if (!Object.hasOwn(STAGES, stage ?? "")) throw new AppError("Choose a stage.");
    if (stage === lead.stage) return null;
    if (stage === "lost" && !reason) throw new AppError("Say why, in a few words.");
    const back = lead.stage === "lost";
    if (back && !reason) throw new AppError("Say why you are opening it again.");
    return {
      data: { stage, lostReason: stage === "lost" ? reason : null, ...(stage === "lost" ? { nextStep: "", remindAt: null } : {}) },
      says: stage === "lost" ? `Lost: ${reason}` : back ? `Opened again: ${reason}` : `${stageLabel(lead.stage)} to ${stageLabel(stage)}`,
      meta: { from: lead.stage, to: stage },
    };
  },

  async next(tx, lead, body) {
    if (lead.stage === "lost") throw new AppError("Open this lead again before you plan something.", 409);
    const nextStep = text(body.nextStep, 160), day = body.remindOn || null;
    if (day && !isDateStr(day)) throw new AppError("Choose a real date.");
    if (day && (day < todayIst() || day > addDays(todayIst(), 366))) throw new AppError("Choose a day between today and a year from now.");
    if (day && !nextStep) throw new AppError("Write what to do on that day.");
    const remindAt = day ? dayRange(day).from : null;
    if (nextStep === lead.nextStep && remindAt?.getTime() === lead.remindAt?.getTime()) return null;
    const says = nextStep ? `Next: ${nextStep}${remindAt ? `, ${shortDay(remindAt)}` : ""}` : `Done: ${lead.nextStep || "reminder"}`;
    return { data: { nextStep, remindAt }, says, meta: { day } };
  },
};

// Every change names the version the person was looking at. The first one wins and the other
// person is told to look again, so nobody undoes a colleague's work without noticing.
export async function changeLead(person, id, body) {
  if (!Object.hasOwn(CHANGES, body.change ?? "")) throw new AppError("Choose what to change.");
  return prisma.$transaction(async (tx) => {
    const lead = await tx.lead.findUnique({ where: { id: String(id) } });
    if (!lead) throw notFound("That lead");
    if (lead.stage === "won") throw new AppError(WON, 409);
    if (lead.version !== body.version) throw stale();
    const made = await CHANGES[body.change](tx, lead, body);
    if (!made) return { version: lead.version };
    const seen = { id: lead.id, version: lead.version, stage: { not: "won" } };
    const done = await tx.lead.updateMany({ where: seen, data: { ...made.data, version: { increment: 1 } } });
    if (!done.count) throw stale();
    await log(tx, person, lead.id, body.change, made.says);
    await recordAudit({ tx, person, action: `lead.${body.change}`, target: lead.cafe, meta: { lead: lead.id, ...made.meta } });
    return { version: lead.version + 1 };
  });
}

// Notes are only added, never changed, so two people writing at once both keep theirs.
export async function addNote(person, id, body) {
  const said = text(body.body, 1000);
  if (!said) throw new AppError("Write something first.");
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.lead.updateMany({ where: { id: String(id), stage: { not: "won" } }, data: { updatedAt: new Date() } });
    if (!count) throw (await tx.lead.count({ where: { id: String(id) } })) ? new AppError(WON, 409) : notFound("That lead");
    return log(tx, person, String(id), "note", said);
  });
}

// The café of this lead was set up. Part of the transaction that creates the café, so a lead
// is never won without one, and never twice.
export async function winLead(tx, person, id, cafe) {
  const lead = await tx.lead.findUnique({ where: { id } });
  if (!lead) throw notFound("That lead");
  if (lead.stage === "won") throw new AppError("This lead already has a café.", 409, { cafeId: lead.tenantId });
  if (lead.stage === "lost") throw new AppError("This lead is marked as lost. Open it again first.", 409);
  const done = await tx.lead.updateMany({
    where: { id, version: lead.version, stage: { in: OPEN_STAGES } },
    data: { stage: "won", tenantId: cafe.id, nextStep: "", remindAt: null, version: { increment: 1 } },
  });
  if (!done.count) throw stale();
  await log(tx, person, id, "stage", `Won: ${cafe.name} was set up`);
  await recordAudit({ tx, person, action: "lead.won", target: lead.cafe, tenantId: cafe.id, meta: { lead: id } });
}

/* ------------------------------- New leads ------------------------------- */

// `ref` makes the same lead arrive only once. Returns its id either way.
async function receive(ref, data, person = null) {
  return prisma.$transaction(async (tx) => {
    const id = randomUUID();
    const { count } = await tx.lead.createMany({ data: [{ id, sourceRef: ref, ...data }], skipDuplicates: true });
    if (!count) return (await tx.lead.findUnique({ where: { sourceRef: ref }, select: { id: true } })).id;
    // Who it was stays in the lead. The audit log is kept longer and read by more people.
    await recordAudit({ tx, person, action: "lead.create", target: data.cafe, meta: { lead: id, source: data.source } });
    return id;
  });
}

export async function addLead(person, body) {
  const key = text(body.key, 64);
  if (key.length < 8) throw new AppError("A retry key is required.");
  const contact = readContact(body);
  if (!contact.cafe) throw new AppError("Enter the café's name.", 400, { field: "cafe" });
  const source = Object.hasOwn(SOURCES, body.source ?? "") ? body.source : "other";
  return { id: await receive(`manual:${key}`, { ...contact, source, assigneeId: person.id, assignee: person.name }, person) };
}

// The form on our website. Sent twice on one day with the same words is one enquiry.
export async function receiveEnquiry(body) {
  const contact = readContact(body, { needsEmail: true });
  const ref = `web:${fingerprint([todayIst(), contact.email, contact.cafe.toLowerCase(), contact.message]).slice(0, 40)}`;
  await receive(ref, { ...contact, source: "website", consent: CONSENT });
}

/* ------------------------------ Old enquiries ------------------------------ */
const TWIN_MS = 120_000;

// Before there were leads, an enquiry was only a line in the audit log. This finds the lines
// that aren't a lead yet. For a while the form wrote both, so a lead of the same person from
// the same minute counts as the same enquiry.
async function oldEnquiries(db = prisma) {
  const lines = await db.auditLog.findMany({
    where: { action: "lead.enquiry" }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 1000,
    select: { id: true, target: true, actorEmail: true, meta: true, createdAt: true },
  });
  if (!lines.length) return [];
  const [taken, known] = await Promise.all([
    db.lead.findMany({ where: { sourceRef: { in: lines.map((l) => `audit:${l.id}`) } }, select: { sourceRef: true } }),
    db.lead.findMany({
      where: { source: "website", sourceRef: null, email: { in: lines.map((l) => l.actorEmail || "") } }, select: { email: true, createdAt: true },
    }),
  ]);
  const done = new Set(taken.map((l) => l.sourceRef));
  const twin = (l) => known.some((k) => k.email === l.actorEmail && Math.abs(k.createdAt - l.createdAt) < TWIN_MS);
  return lines.filter((l) => !done.has(`audit:${l.id}`) && !twin(l)).map((l) => {
    const email = cleanEmail(l.actorEmail) || "", cafe = text(l.target, 120);
    // Only what was written down. The old form used the email address when no café was given.
    return { ref: `audit:${l.id}`, name: text(parseMap(l.meta).name, 80), email, cafe: cafe.toLowerCase() === email ? "" : cafe, at: l.createdAt };
  });
}

export const previewOld = async () => ({ rows: await oldEnquiries() });

// Brings them in. Run twice, the second time finds nothing left to do.
export const importOld = (person) => withLock("platform", "old-enquiries", async (tx) => {
  const found = (await oldEnquiries(tx)).map((l) => ({ ...l, id: randomUUID() }));
  if (!found.length) return { added: 0 };
  await tx.lead.createMany({
    data: found.map(({ id, ref, name, email, cafe, at }) => ({ id, sourceRef: ref, name, email, cafe, source: "website", createdAt: at, updatedAt: at })),
  });
  const line = { kind: "system", author: person.name || person.email, authorId: person.id, body: "Brought in from the old enquiry list" };
  await tx.leadNote.createMany({ data: found.map((l) => ({ leadId: l.id, ...line })) });
  await recordAudit({ tx, person, action: "lead.import", meta: { added: found.length } });
  return { added: found.length };
});
