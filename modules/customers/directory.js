import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { parseTiers, tierFor } from "@/lib/loyalty";
import { can } from "@/modules/access/rules";
import { logActivity } from "@/modules/activity/service";
import { feedbackOf } from "@/modules/feedback/service";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { ledgerWords, maskEmail, maskPhone, realEmail, tierRange } from "./tiers";

const PAGE = 30;

// What each guest has bought: paid bills only, at the outlets this person may see.
export const bought = ({ tenantId, branchIds = null }) => Prisma.sql`
  select o."userId", count(*)::int as "orders", sum(coalesce(o."totalPaise", o."total" * 100))::bigint as "spent", max(coalesce(o."paidAt", o."createdAt")) as "last"
  from "Order" o
  where o."tenantId" = ${tenantId} and o."paymentStatus" = 'paid' and o."status" <> 'cancelled' and o."voidedAt" is null
    ${branchIds === null ? Prisma.empty : Prisma.sql`and o."branchId" = any(${branchIds}::text[])`}
  group by o."userId"`;

// Whoever may download the contacts may read them. Everybody else sees the masked ones.
const seesContacts = (gate) => can(gate.staff.role, "customers.export");
const contact = (gate, u) => (seesContacts(gate) ? { phone: u.phone || "", email: realEmail(u.email) } : { phone: maskPhone(u.phone), email: maskEmail(u.email) });

// A manager can look up a number or address they were given, but can't piece one together by
// trying parts of it.
function matching(gate, typed) {
  const q = text(typed, 120);
  if (!q) return Prisma.empty;
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`, digits = q.replace(/\D/g, "").replace(/^0+(?=\d{10})/, "");
  const ways = [Prisma.sql`u."name" ilike ${like}`];
  if (seesContacts(gate)) {
    ways.push(Prisma.sql`(u."email" ilike ${like} and u."email" not like '%@phone.shoku')`);
    if (digits.length >= 3) ways.push(Prisma.sql`u."phone" like ${`%${digits}%`}`);
  } else {
    ways.push(Prisma.sql`lower(u."email") = ${q.toLowerCase()}`);
    if (digits.length === 4 || digits.length >= 10) ways.push(Prisma.sql`u."phone" like ${`%${digits}`}`);
  }
  return Prisma.sql`and (${Prisma.join(ways, " or ")})`;
}

const ORDER = {
  recent: Prisma.sql`s."last" desc nulls last, u."createdAt" desc`,
  spend: Prisma.sql`s."spent" desc nulls last`,
  points: Prisma.sql`u."points" desc`,
  name: Prisma.sql`lower(u."name") asc nulls last`,
};

// Someone tied to outlets only meets the guests who ordered there.
const metHere = (gate) => (gate.branchIds === null ? Prisma.empty : Prisma.sql`
  and exists (select 1 from "Order" x where x."userId" = u."id" and x."tenantId" = ${gate.tenantId} and x."branchId" = any(${gate.branchIds}::text[]))`);

async function find(gate, tiers, { q, tier, sort }, part = Prisma.empty) {
  const range = tier ? tierRange(tiers, tier) : null;
  const rows = await prisma.$queryRaw`
    select u."id", u."name", u."email", u."phone", u."points", u."waOptIn", u."createdAt", coalesce(s."orders", 0) as "orders", coalesce(s."spent", 0) as "spent", s."last", (count(*) over ())::int as "found"
    from "User" u left join (${bought(gate)}) s on s."userId" = u."id"
    where u."tenantId" = ${gate.tenantId} and u."role" = 'customer' ${metHere(gate)} ${matching(gate, q)}
      ${range && range.from !== null ? Prisma.sql`and u."points" >= ${range.from}` : Prisma.empty}
      ${range && range.below !== null ? Prisma.sql`and u."points" < ${range.below}` : Prisma.empty}
    order by ${Object.hasOwn(ORDER, sort ?? "") ? ORDER[sort] : ORDER.recent}, u."id" ${part}`;
  return {
    found: rows[0]?.found || 0,
    rows: rows.map((u) => ({
      id: u.id, name: u.name || "", ...contact(gate, u), points: u.points, tier: tierFor(u.points, tiers).name,
      orders: u.orders, spentPaise: Number(u.spent), lastAt: u.last, joinedAt: u.createdAt, messages: u.waOptIn,
    })),
  };
}

const tiersOf = async (gate) => parseTiers((await prisma.tenant.findUnique({ where: { id: gate.tenantId }, select: { tiers: true } }))?.tiers);

export async function listCustomers(gate, filters) {
  const tiers = await tiersOf(gate), page = wholeNumber(filters.page, { min: 1, max: 10_000, fallback: 1 });
  const { rows, found } = await find(gate, tiers, filters, Prisma.sql`limit ${PAGE} offset ${(page - 1) * PAGE}`);
  if (!rows.length && page > 1) return listCustomers(gate, { ...filters, page: 1 });
  return { rows, found, page, pages: Math.max(1, Math.ceil(found / PAGE)), tiers: tiers.map((t) => t.name) };
}

export async function exportCustomers(gate, filters) {
  if (!can(gate.staff.role, "customers.export")) throw new AppError("Only the owner can download the customer list.", 403);
  const { rows } = await find(gate, await tiersOf(gate), filters);
  await logActivity({ gate, action: "customer.export", target: `${rows.length} ${rows.length === 1 ? "customer" : "customers"}` });
  return rows;
}

const numberOf = (o) => o.orderNo || o.invoiceNo || o.id.slice(-6).toUpperCase();
const stateOf = (o) => (o.voidedAt ? "Voided" : o.status === "cancelled" ? "Cancelled" : o.paymentStatus !== "paid" ? "Not paid" : "");

export async function customerDetail(gate, id) {
  const { tenantId, branchIds } = gate, here = branchIds === null ? {} : { branchId: { in: branchIds } };
  const u = await prisma.user.findFirst({
    where: { id: String(id), tenantId, role: "customer", ...(branchIds === null ? {} : { orders: { some: { tenantId, ...here } } }) },
    select: { id: true, name: true, email: true, phone: true, points: true, waOptIn: true, createdAt: true },
  });
  if (!u) throw notFound("That customer");
  const [tiers, orders, [sum], entries, feedback] = await Promise.all([
    tiersOf(gate),
    prisma.order.findMany({
      where: { tenantId, userId: u.id, ...here }, orderBy: { createdAt: "desc" }, take: 20,
      select: { id: true, orderNo: true, invoiceNo: true, total: true, totalPaise: true, status: true, paymentStatus: true, voidedAt: true, createdAt: true, branch: { select: { name: true } } },
    }),
    prisma.$queryRaw`select * from (${bought(gate)}) s where s."userId" = ${u.id}`,
    prisma.pointsEntry.findMany({ where: { tenantId, userId: u.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50 }),
    feedbackOf(gate, u.id),
  ]);
  const about = new Map((await prisma.order.findMany({
    where: { tenantId, id: { in: entries.map((e) => e.orderId).filter(Boolean) } }, select: { id: true, orderNo: true, invoiceNo: true, branchId: true },
  })).map((o) => [o.id, o]));
  // Points from an order at another outlet would tell a manager about that order.
  const mine = entries.filter((e) => branchIds === null || !e.orderId || branchIds.includes(about.get(e.orderId)?.branchId));
  const tier = tierFor(u.points, tiers);
  return {
    id: u.id, name: u.name || "", ...contact(gate, u), points: u.points, tier: tier.name, next: tier.next && { name: tier.next.name, toGo: tier.next.toGo },
    joinedAt: u.createdAt, messages: u.waOptIn, orderCount: sum?.orders || 0, spentPaise: Number(sum?.spent || 0), lastAt: sum?.last || null,
    orders: orders.map((o) => ({ id: o.id, number: numberOf(o), at: o.createdAt, paise: o.totalPaise ?? o.total * 100, outlet: o.branch?.name || "", state: stateOf(o) })),
    ledger: mine.map((e) => ({ id: e.id, delta: e.delta, what: ledgerWords(e.reason), order: about.has(e.orderId) ? numberOf(about.get(e.orderId)) : "", at: e.createdAt })),
    hidden: entries.length - mine.length,
    feedback,
  };
}
