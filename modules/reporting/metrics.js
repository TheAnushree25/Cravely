import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

// Every sales number in the app comes from here, so two screens can't disagree.
//
// A sale is paid, not cancelled and not voided, counted at the moment the money came in, at
// the amount the guest paid. Amounts are whole paise. A question is { tenantId, branchIds,
// from, to, db }: `branchIds` null means every outlet, an empty list means none.
const PAISE = Prisma.sql`coalesce(o."totalPaise", o."total" * 100)`;
const INDIA = Prisma.sql`(o."paidAt" + interval '330 minutes')`;

// Our columns hold UTC without saying so. Without this, Postgres would read a date from the
// app in the database's own time zone and shift every day by hours.
const utc = (at) => Prisma.sql`(${at}::timestamptz at time zone 'UTC')`;

const inOutlets = (branchIds, column = Prisma.sql`o."branchId"`) => {
  if (branchIds === null) return Prisma.empty;
  return branchIds.length ? Prisma.sql`and ${column} in (${Prisma.join(branchIds)})` : Prisma.sql`and false`;
};
const sold = ({ tenantId, branchIds = null }) => Prisma.sql`
  o."tenantId" = ${tenantId} and o."paymentStatus" = 'paid' and o."status" <> 'cancelled' and o."voidedAt" is null ${inOutlets(branchIds)}`;
const isSale = (q) => Prisma.sql`${sold(q)} and o."paidAt" >= ${utc(q.from)} and o."paidAt" < ${utc(q.to)}`;

// No orders means there is no average, which isn't the same as an average of zero.
const figures = (row) => {
  const orders = Number(row?.orders || 0), salesPaise = Number(row?.paise || 0);
  return { orders, salesPaise, averagePaise: orders ? Math.round(salesPaise / orders) : null };
};

export async function salesSummary({ db = prisma, ...q }) {
  const [row] = await db.$queryRaw`select count(*) as orders, sum(${PAISE}) as paise from "Order" o where ${isSale(q)}`;
  return figures(row);
}

// Map of outlet id → figures. Sales without an outlet are under null.
export async function salesByOutlet({ db = prisma, ...q }) {
  const rows = await db.$queryRaw`select o."branchId" as id, count(*) as orders, sum(${PAISE}) as paise from "Order" o where ${isSale(q)} group by 1`;
  return new Map(rows.map((r) => [r.id, figures(r)]));
}

// Sales in equal steps counted from `from`: Map of step number → figures. With `perOutlet`
// the keys are "outlet id:step".
export async function salesOverTime({ db = prisma, ...q }, seconds, { perOutlet = false } = {}) {
  const outlet = perOutlet ? Prisma.sql`o."branchId"` : Prisma.sql`null::text`;
  const rows = await db.$queryRaw`
    select ${outlet} as id, floor(extract(epoch from o."paidAt" - ${utc(q.from)}) / ${seconds}::int)::int as step, count(*) as orders, sum(${PAISE}) as paise
    from "Order" o where ${isSale(q)} group by 1, 2`;
  return new Map(rows.map((r) => [perOutlet ? `${r.id}:${r.step}` : r.step, figures(r)]));
}

// When the very first sale was, whatever the dates asked about: Map of outlet id → date, or
// the one answer under null. (Without a group the index finds that one right away.)
export async function firstSales({ db = prisma, ...q }, { perOutlet = false } = {}) {
  const rows = perOutlet
    ? await db.$queryRaw`select o."branchId" as id, min(o."paidAt") as at from "Order" o where ${sold(q)} group by 1`
    : await db.$queryRaw`select null::text as id, min(o."paidAt") as at from "Order" o where ${sold(q)}`;
  return new Map(rows.map((r) => [r.id, r.at]));
}

// What was sold, most first. Money is the menu price before offers and tax, because an
// offer belongs to the whole bill and not to one line of it.
export async function itemsSold({ db = prisma, ...q }, { perOutlet = false } = {}) {
  const outlet = perOutlet ? Prisma.sql`o."branchId"` : Prisma.sql`null::text`;
  const rows = await db.$queryRaw`
    select ${outlet} as outlet, l."itemId" as id, max(i."name") as name, max(i."img") as img, sum(l."qty") as qty, sum(l."qty" * coalesce(l."unitPaise", l."unit" * 100)) as paise
    from "Order" o join "OrderItem" l on l."orderId" = o."id" join "Item" i on i."id" = l."itemId"
    where ${isSale(q)} group by 1, 2 order by qty desc, paise desc, name`;
  return rows.map((r) => ({ outlet: r.outlet, id: r.id, name: r.name, img: r.img, qty: Number(r.qty), salesPaise: Number(r.paise) }));
}

// Each order has one channel: rung up at the till, else ordered at a table, else pickup.
const CHANNEL = Prisma.sql`case when o."source" = 'pos' then 'till' when o."tableId" is not null or o."fulfilment" = 'dinein' then 'table' else 'pickup' end`;
const METHOD = Prisma.sql`case when o."paymentMethod" in ('cash', 'upi', 'card') then o."paymentMethod"
  when o."source" = 'pos' or o."payment" in ('counter', 'cash') then 'other' else 'online' end`;

async function salesBy(column, { db = prisma, ...q }) {
  const rows = await db.$queryRaw`select ${column} as id, count(*) as orders, sum(${PAISE}) as paise from "Order" o where ${isSale(q)} group by 1`;
  return new Map(rows.map((r) => [r.id, figures(r)]));
}
export const salesByChannel = (q) => salesBy(CHANNEL, q);
export const salesByMethod = (q) => salesBy(METHOD, q);

// Orders per weekday (1 = Monday) and hour, on India's clock: Map of "day:hour" → orders.
export async function ordersByHour({ db = prisma, ...q }) {
  const rows = await db.$queryRaw`
    select extract(isodow from ${INDIA})::int as day, extract(hour from ${INDIA})::int as hour, count(*) as orders from "Order" o where ${isSale(q)} group by 1, 2`;
  return new Map(rows.map((r) => [`${r.day}:${r.hour}`, Number(r.orders)]));
}

// Of the guests who bought something, how many had bought before. Bills without a guest
// (a walk-in at the till) can't tell us. Map of outlet id → { guests, again }; without
// `perOutlet` the one answer is under null.
export async function guestsWhoReturned({ db = prisma, ...q }, { perOutlet = false } = {}) {
  const outlet = perOutlet ? Prisma.sql`o."branchId"` : Prisma.sql`null::text`;
  const samePlace = perOutlet ? Prisma.sql`and o."branchId" is not distinct from g."outlet"` : Prisma.empty;
  const rows = await db.$queryRaw`
    select g."outlet" as id, count(*) as guests, count(*) filter (where exists (
      select 1 from "Order" o where ${sold(q)} ${samePlace} and o."userId" = g."userId" and o."paidAt" < g."latest")) as again
    from (select ${outlet} as "outlet", o."userId", max(o."paidAt") as "latest"
      from "Order" o join "User" u on u."id" = o."userId" and u."role" = 'customer' where ${isSale(q)} group by 1, 2) g
    group by 1`;
  return new Map(rows.map((r) => [r.id, { guests: Number(r.guests), again: Number(r.again) }]));
}

// People seated, by outlet, from the visits that were recorded. An outlet that isn't in the
// map didn't record any, which says nothing about how full it was.
export async function peopleSeated({ db = prisma, tenantId, branchIds = null, from, to }) {
  const rows = await db.$queryRaw`
    select v."branchId" as id, sum(v."party") as people from "Visit" v
    where v."tenantId" = ${tenantId} and v."seatedAt" >= ${utc(from)} and v."seatedAt" < ${utc(to)} ${inOutlets(branchIds, Prisma.sql`v."branchId"`)} group by 1`;
  return new Map(rows.map((r) => [r.id, Number(r.people)]));
}
