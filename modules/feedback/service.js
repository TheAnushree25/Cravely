import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { logActivity } from "@/modules/activity/service";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { dayRange, isDateStr } from "@/modules/shared/time";

const PAGE = 30;
export const REPLY_MAX = 500;

// Older ratings don't know their outlet, but the order they are about does.
const OUTLET = Prisma.sql`coalesce(f."branchId", o."branchId")`;
const FROM = Prisma.sql`from "Feedback" f
  left join "Order" o on o."id" = f."orderId" and o."tenantId" = f."tenantId"
  left join "Branch" b on b."id" = ${OUTLET} and b."tenantId" = f."tenantId"
  left join "User" u on u."id" = f."userId" and u."tenantId" = f."tenantId"`;
const WHAT = Prisma.sql`f."id", coalesce(nullif(f."name", ''), u."name") as "name", u."guest", f."rating", f."comment", f."reply", f."repliedAt", f."repliedBy", f."createdAt",
  ${OUTLET} as "branchId", b."name" as "outlet", o."id" as "orderId", coalesce(o."orderNo", o."invoiceNo") as "number", o."tableLabel"`;

// A rating without words has nothing to answer, so it only shows under "all".
const VIEWS = {
  unanswered: Prisma.sql`f."repliedAt" is null and f."comment" <> ''`,
  answered: Prisma.sql`f."repliedAt" is not null`,
  all: Prisma.sql`true`,
};

const mayRead = (gate) => Prisma.sql`f."tenantId" = ${gate.tenantId} ${gate.branchIds === null ? Prisma.empty : Prisma.sql`and ${OUTLET} = any(${gate.branchIds}::text[])`}`;
const utc = (at) => Prisma.sql`(${at}::timestamptz at time zone 'UTC')`;

function chosen(gate, { branchId, first, last, q }) {
  const rules = [mayRead(gate)], words = text(q, 100);
  if (branchId) rules.push(Prisma.sql`${OUTLET} = ${String(branchId)}`);
  if (isDateStr(first)) rules.push(Prisma.sql`f."createdAt" >= ${utc(dayRange(first).from)}`);
  if (isDateStr(last)) rules.push(Prisma.sql`f."createdAt" < ${utc(dayRange(last).to)}`);
  if (words) {
    const like = `%${words.replace(/[\\%_]/g, "\\$&")}%`;
    rules.push(Prisma.sql`(f."comment" ilike ${like} or f."name" ilike ${like} or u."name" ilike ${like} or o."orderNo" ilike ${like} or o."invoiceNo" ilike ${like})`);
  }
  return Prisma.join(rules, " and ");
}

const shape = (f) => ({
  id: f.id, name: f.name || "Guest", visitor: !f.name || !!f.guest, rating: f.rating, comment: f.comment || "", at: f.createdAt, outlet: f.outlet || "",
  order: f.orderId ? { number: f.number || f.orderId.slice(-6).toUpperCase(), table: f.tableLabel || "" } : null,
  reply: f.reply || "", repliedAt: f.repliedAt, repliedBy: f.repliedBy || "",
});

export async function feedbackPage(gate, filters) {
  const view = Object.hasOwn(VIEWS, filters.view ?? "") ? filters.view : "unanswered", page = wholeNumber(filters.page, { min: 1, max: 10_000, fallback: 1 });
  const rating = wholeNumber(filters.rating ?? "", { min: 1, max: 5 });
  const base = chosen(gate, filters), rated = rating ? Prisma.sql`f."rating" = ${rating}` : Prisma.sql`true`;
  const [rows, [sum], spread] = await Promise.all([
    prisma.$queryRaw`select ${WHAT} ${FROM} where ${base} and ${rated} and ${VIEWS[view]} order by f."createdAt" desc, f."id" limit ${PAGE} offset ${(page - 1) * PAGE}`,
    prisma.$queryRaw`select count(*)::int as "all", (count(*) filter (where ${VIEWS.unanswered}))::int as "unanswered", (count(*) filter (where ${VIEWS.answered}))::int as "answered" ${FROM} where ${base} and ${rated}`,
    prisma.$queryRaw`select f."rating", count(*)::int as "count" ${FROM} where ${base} group by f."rating"`,
  ]);
  if (!rows.length && page > 1) return feedbackPage(gate, { ...filters, page: 1 });
  const total = spread.reduce((n, s) => n + s.count, 0);
  return {
    view, page, pages: Math.max(1, Math.ceil(sum[view] / PAGE)), counts: sum, rows: rows.map(shape),
    total, average: total ? spread.reduce((n, s) => n + s.rating * s.count, 0) / total : null,
    spread: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: spread.find((s) => s.rating === stars)?.count || 0 })),
  };
}

// What one guest said, for their page in the customer list.
export async function feedbackOf(gate, userId) {
  const rows = await prisma.$queryRaw`select ${WHAT} ${FROM} where ${mayRead(gate)} and f."userId" = ${userId} order by f."createdAt" desc limit 10`;
  return rows.map(shape);
}

// `seen` is when the answer on the screen was written, or nothing when there was none. If a
// colleague answered in between, theirs stays.
export async function reply(gate, id, { reply: typed, seen }) {
  const words = text(typed, REPLY_MAX + 1), before = seen ? new Date(seen) : null;
  if (!words) throw new AppError("Write your reply first.");
  if (words.length > REPLY_MAX) throw new AppError(`Keep the reply under ${REPLY_MAX} characters.`);
  if (before && Number.isNaN(before.getTime())) throw new AppError("Open this feedback again.");
  return prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw`select ${WHAT} ${FROM} where ${mayRead(gate)} and f."id" = ${String(id)}`;
    if (!row) throw notFound("That feedback");
    const now = new Date();
    const saved = await tx.feedback.updateMany({ where: { id: row.id, repliedAt: before }, data: { reply: words, repliedAt: now, repliedBy: gate.staff.name } });
    if (!saved.count) throw new AppError("Somebody else just answered this. Open it again to read their reply.", 409);
    await logActivity({ gate, tx, branchId: row.branchId, action: "feedback.reply", target: row.name || "Guest", meta: { stars: row.rating } });
    return shape({ ...row, reply: words, repliedAt: now, repliedBy: gate.staff.name });
  });
}
