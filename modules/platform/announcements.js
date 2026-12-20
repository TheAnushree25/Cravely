import { recordAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { withLock } from "@/modules/shared/live";
import { addMinutes } from "@/modules/shared/time";
import { audienceText, NOBODY, parseAudience, reachText, readAnnouncement, readAudience, stateOf } from "./announcementRules";

// Announcements to cafés. Who gets one is written down (AnnouncementTarget) in the moment it
// goes out, and only those people see it, whatever changes afterwards.

const PAGE = 20, YEAR = 366 * 1440;
const OWNERS = ["owner", "admin"], TEAM = [...OWNERS, "manager", "staff", "cashier"]; // "admin" and "staff" are older names

// "Payment late" follows the invoices, as on the billing page. A suspended café can only
// open its plan and support, so it is left out.
function cafesOf({ who, cafes = [] }, now) {
  const paying = { status: { in: ["active", "past_due"] } }, late = { status: "open", dueAt: { lt: now } }, plan = who.replace(/^plan:/, "");
  const groups = {
    all: {},
    cafes: { id: { in: cafes } },
    trialing: { subscription: { status: "trialing", OR: [{ trialEndsAt: null }, { trialEndsAt: { gte: now } }] } },
    active: { subscription: paying, invoices: { none: late } },
    past_due: { subscription: paying, invoices: { some: late } },
  };
  const group = Object.hasOwn(groups, who) ? groups[who] : { OR: [{ subscription: { planCode: plan, status: { not: "cancelled" } } }, { subscription: null, plan }] };
  return { ...group, status: { not: "suspended" } };
}

const peopleOf = (db, audience, now) => db.user.findMany({
  where: { role: { in: audience.people === "owners" ? OWNERS : TEAM }, staffStatus: "active", tenant: cafesOf(audience, now) }, select: { id: true, tenantId: true },
});
const count = (people) => ({ people: people.length, cafes: new Set(people.map((u) => u.tenantId)).size });
// The reach and the list of people, written together.
const written = (people) => {
  const reach = count(people);
  return { reachUsers: reach.people, reachCafes: reach.cafes, targets: { createMany: { data: people.map((u) => ({ userId: u.id, tenantId: u.tenantId })) } } };
};

export const reach = async (choice) => count(await peopleOf(prisma, readAudience(choice), new Date()));

export async function choices() {
  const [plans, cafes] = await Promise.all([
    prisma.plan.findMany({ select: { code: true, name: true }, orderBy: [{ sort: "asc" }, { code: "asc" }] }),
    prisma.tenant.findMany({ where: { status: { not: "suspended" } }, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }] }),
  ]);
  return { plans, cafes };
}

// Sends now or puts it in line. `body.reach` is what the person saw before pressing the
// button; when that is no longer true they are asked again with the new numbers.
export async function publish(person, body, now = new Date()) {
  const requestId = text(body.requestId, 64), wanted = readAnnouncement(body), { scheduledAt } = wanted;
  if (!requestId) throw new AppError("A retry key is required.");
  return withLock("announcement", requestId, async (tx) => {
    const first = await tx.announcement.findUnique({ where: { requestId } });
    if (first) {
      if (["title", "body", "audience"].some((k) => first[k] !== wanted[k]) || +first.scheduledAt !== +scheduledAt) throw new AppError("This one was already sent with other words. Start a new announcement.", 409);
      return { id: first.id, people: first.reachUsers, cafes: first.reachCafes };
    }
    if (scheduledAt && scheduledAt <= now) throw new AppError("That time has already passed. Choose a later one.");
    if (scheduledAt > addMinutes(now, YEAR)) throw new AppError("Choose a time within a year.");

    const audience = JSON.parse(wanted.audience), people = await peopleOf(tx, audience, now), found = count(people);
    if (!people.length) throw new AppError("Nobody would get this. Choose other cafés.");
    if (found.people !== body.reach?.people || found.cafes !== body.reach?.cafes) throw new AppError(`It now reaches ${reachText(found)}. If that is right, send it again.`, 409, { reach: found });

    const { targets, ...numbers } = written(people);
    const { id } = await tx.announcement.create({ data: { ...wanted, ...numbers, requestId, createdBy: person.name, ...(scheduledAt ? {} : { targets }) }, select: { id: true } });
    await recordAudit({ person, tx, requestId, action: scheduledAt ? "announcement.schedule" : "announcement.publish", target: wanted.title, meta: { announcementId: id, audience, ...found, scheduledAt } });
    return { id, ...found };
  });
}

// A second copy of the app passes a locked row by, and cancelling waits until it is free.
const sendOne = (db, id, now) => db.$transaction(async (tx) => {
  const [free] = await tx.$queryRaw`SELECT "id" FROM "Announcement" WHERE "id" = ${id} FOR UPDATE SKIP LOCKED`;
  const row = free && (await tx.announcement.findFirst({ where: { id, cancelledAt: null, targets: { none: {} } } }));
  if (!row) return false;
  const people = await peopleOf(tx, parseAudience(row.audience), now), log = { tx, target: row.title };
  await tx.announcement.update({ where: { id }, data: people.length ? written(people) : { cancelledAt: now, cancelledBy: NOBODY, reachUsers: 0, reachCafes: 0 } });
  await recordAudit(people.length ? { ...log, action: "announcement.publish", meta: { announcementId: id, ...count(people) } } : { ...log, action: "announcement.cancel", meta: { announcementId: id, reason: NOBODY } });
  return people.length > 0;
});

// Sends the scheduled ones whose time has come. Runs every minute, without a request.
export async function publishDue({ db = prisma, now = new Date() } = {}) {
  const due = await db.announcement.findMany({ where: { scheduledAt: { lte: now }, cancelledAt: null, targets: { none: {} } }, orderBy: { scheduledAt: "asc" }, select: { id: true }, take: 50 });
  let sent = 0;
  for (const { id } of due) if (await sendOne(db, id, now)) sent++;
  return sent ? `sent ${sent} announcement${sent === 1 ? "" : "s"}` : undefined;
}

const isSent = (a) => a._count.targets > 0 || !a.scheduledAt;

// A scheduled one never goes out, one that is already out stops showing. What people did with
// it stays. Says which of the two it was, because it may have gone out a second ago.
export function cancel(person, id) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Announcement" WHERE "id" = ${String(id)} FOR UPDATE`;
    const row = await tx.announcement.findUnique({ where: { id: String(id) }, select: { title: true, scheduledAt: true, cancelledAt: true, _count: { select: { targets: true } } } });
    if (!row) throw notFound("That announcement");
    const sent = isSent(row);
    if (!row.cancelledAt) {
      await tx.announcement.update({ where: { id }, data: { cancelledAt: new Date(), cancelledBy: person.name } });
      await recordAudit({ person, tx, action: "announcement.cancel", target: row.title, meta: { announcementId: id, sent } });
    }
    return { sent };
  });
}

export async function history({ page: asked }) {
  const total = await prisma.announcement.count();
  const page = Math.min(wholeNumber(asked, { min: 1, max: 10_000, fallback: 1 }), Math.max(1, Math.ceil(total / PAGE)));
  const rows = await prisma.announcement.findMany({ include: { _count: { select: { targets: true } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * PAGE, take: PAGE });
  const audiences = rows.map((a) => parseAudience(a.audience));
  const [marks, plans, cafes] = await Promise.all([
    prisma.announcementReceipt.groupBy({ by: ["announcementId"], where: { announcementId: { in: rows.map((a) => a.id) } }, _count: { _all: true, ackAt: true, dismissedAt: true } }),
    prisma.plan.findMany({ select: { code: true, name: true } }),
    prisma.tenant.findMany({ where: { id: { in: audiences.flatMap((a) => a.cafes || []) } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const planNames = Object.fromEntries(plans.map((p) => [p.code, p.name])), marked = new Map(marks.map((m) => [m.announcementId, m._count]));
  return {
    rows: rows.map((a, i) => {
      const done = marked.get(a.id);
      return {
        id: a.id, title: a.title, body: a.body, state: stateOf({ sent: isSent(a), cancelledAt: a.cancelledAt }),
        audience: audienceText(audiences[i], planNames), cafeNames: cafes.filter((c) => audiences[i].cafes?.includes(c.id)).map((c) => c.name),
        when: a.scheduledAt || a.createdAt, by: a.createdBy, cancelledAt: a.cancelledAt, cancelledBy: a.cancelledBy, people: a.reachUsers, cafes: a.reachCafes,
        // Only what was sent to a written-down list can be measured against it.
        ...(a._count.targets ? { seen: done?._all || 0, confirmed: done?.ackAt || 0, dismissed: done?.dismissedAt || 0 } : {}),
      };
    }),
    total, page, size: PAGE,
  };
}

/* ------------------------------ In the café's console ------------------------------ */

// What this person hasn't confirmed or dismissed yet, the newest first.
export async function newsFor({ tenantId, staff }) {
  const rows = await prisma.announcement.findMany({
    where: {
      cancelledAt: null, targets: { some: { userId: staff.id, tenantId } },
      receipts: { none: { userId: staff.id, OR: [{ ackAt: { not: null } }, { dismissedAt: { not: null } }] } },
    },
    select: { id: true, title: true, body: true, scheduledAt: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 20,
  });
  const at = (a) => a.scheduledAt || a.createdAt;
  return rows.sort((a, b) => at(b) - at(a)).map(({ id, title, body }) => ({ id, title, body }));
}

const MARKS = { seen: null, ack: "ackAt", dismiss: "dismissedAt" };

// Each mark is kept once, with its first time, however often it is sent.
export async function mark({ tenantId, staff }, { id, action }) {
  if (!Object.hasOwn(MARKS, String(action))) throw new AppError("An announcement can be seen, confirmed or dismissed.");
  const mine = { announcementId: String(id), userId: staff.id }, column = MARKS[action];
  if (!(await prisma.announcementTarget.count({ where: { ...mine, tenantId } }))) throw notFound("That announcement");
  await prisma.announcementReceipt.createMany({ data: [mine], skipDuplicates: true });
  if (column) await prisma.announcementReceipt.updateMany({ where: { ...mine, [column]: null }, data: { [column]: new Date() } });
}
