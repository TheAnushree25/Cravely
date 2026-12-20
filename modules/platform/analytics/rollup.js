// Sales of every café per India day (TenantRollup), so a year of all cafés can be shown without
// reading a year of orders. A sale is what modules/reporting/metrics.js calls one: paid, not
// cancelled, not voided, on the day the money came in, at what the guest paid.
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { addDays, dayRange, todayIst } from "@/modules/shared/time";

const RECENT_DAYS = 3, CORRECTED_DAYS = 90, CHUNK = 5000, CHUNKS = 20;

// Our columns hold UTC without saying so.
export const utc = (at) => Prisma.sql`(${at}::timestamptz at time zone 'UTC')`;

// Every café with every day it has existed, from `first` on. A café begins on the day it was
// added, or with its first sale when its history was brought along from somewhere else.
const daysOfCafes = (first, last) => Prisma.sql`
  select t."id" as "tenantId", to_char(g, 'YYYY-MM-DD') as "date" from "Tenant" t
  cross join lateral (select least(t."createdAt", (select min(o."paidAt") from "Order" o where o."tenantId" = t."id")) + interval '330 minutes' as "at") born
  cross join generate_series(greatest(date_trunc('day', born."at"), cast(${first}::text as timestamp)), cast(${last}::text as timestamp), interval '1 day') g`;

// Older days on which something changed: a bill of that day was cancelled since.
const corrected = (since) => Prisma.sql`
  select distinct o."tenantId", to_char(o."paidAt" + interval '330 minutes', 'YYYY-MM-DD') as "date"
  from "Branch" b join "Order" o on o."branchId" = b."id" and o."status" = 'cancelled' and o."createdAt" >= ${utc(new Date(since - CORRECTED_DAYS * 86_400_000))}
  where o."tenantId" is not null and o."paidAt" < ${utc(since)} and greatest(o."cancelledAt", o."voidedAt") >= ${utc(since)}`;

const neverCounted = (last) => Prisma.sql`
  select d."tenantId", d."date" from (${daysOfCafes(null, last)}) d
  where not exists (select 1 from "TenantRollup" r where r."tenantId" = d."tenantId" and r."date" = d."date")
  order by d."date" desc limit ${CHUNK}`;

// Counts the sales of the given cafés and days, one short look into the order index for each.
const counted = (days) => Prisma.sql`
  select d."tenantId", d."date", s."paise", s."orders" from (${days}) d cross join lateral (
    select coalesce(sum(coalesce(o."totalPaise", o."total" * 100)), 0)::bigint as "paise", count(*) as "orders" from "Order" o
    where o."tenantId" = d."tenantId" and o."paymentStatus" = 'paid' and o."status" <> 'cancelled' and o."voidedAt" is null
      and o."paidAt" >= d."date"::timestamp - interval '330 minutes' and o."paidAt" < d."date"::timestamp + interval '1110 minutes') s`;

const save = (db, days, now) => db.$executeRaw`
  insert into "TenantRollup" ("id", "tenantId", "date", "gmvPaise", "orders", "updatedAt")
  select c."tenantId" || ':' || c."date", c."tenantId", c."date", c."paise"::int, c."orders"::int, ${utc(now)} from (${counted(days)}) c
  on conflict ("tenantId", "date") do update set "gmvPaise" = excluded."gmvPaise", "orders" = excluded."orders", "updatedAt" = excluded."updatedAt"`;

// Runs every few minutes. The last three days are counted again each time, or all days since the
// last run when that was longer ago. Older days are counted again when a bill of theirs was
// cancelled since, and whatever was never counted is added, newest first. So it may run twice,
// or not at all for a week, and the numbers still come out right.
export async function rollUp({ db = prisma, now = new Date() } = {}) {
  const today = todayIst(now), recent = addDays(today, 1 - RECENT_DAYS), last = await lastRollUp(db);
  const first = last && todayIst(last) < recent ? todayIst(last) : recent;
  await save(db, daysOfCafes(first, today), now);
  await save(db, corrected(dayRange(first).from), now);
  let added = 0;
  for (let i = 0; i < CHUNKS; i++) {
    const days = await save(db, neverCounted(today), now);
    added += days;
    if (days < CHUNK) break;
  }
  return added ? `added ${added} missing days` : undefined;
}

/* -------------------------------- Reading -------------------------------- */

// Sales between two India days, both included: finished days from the rollups, today live.
const sales = (first, last, today) => Prisma.sql`
  select r."tenantId", r."date", r."gmvPaise"::bigint as "paise", r."orders"::bigint as "orders"
  from "TenantRollup" r where r."date" >= ${first} and r."date" <= ${last} and r."date" < ${today}
  ${last < today ? Prisma.empty : Prisma.sql`union all ${counted(daysOfCafes(today, today))}`}`;

// Map(month -> { paise, orders }). A month nothing is known about isn't in it.
export async function salesByMonth(first, last, { db = prisma, now = new Date() } = {}) {
  const rows = await db.$queryRaw`
    select substr(s."date", 1, 7) as "month", sum(s."paise")::float8 as "paise", sum(s."orders")::float8 as "orders"
    from (${sales(first, last, todayIst(now))}) s group by 1`;
  return new Map(rows.map((r) => [r.month, { paise: r.paise, orders: r.orders }]));
}

export function topCafes(first, last, { db = prisma, now = new Date(), limit = 8 } = {}) {
  return db.$queryRaw`
    select t."id", t."name", coalesce(p."name", x."planCode") as "plan", sum(s."paise")::float8 as "paise", sum(s."orders")::float8 as "orders"
    from (${sales(first, last, todayIst(now))}) s join "Tenant" t on t."id" = s."tenantId"
    left join "Subscription" x on x."tenantId" = t."id" left join "Plan" p on p."code" = x."planCode"
    group by t."id", p."name", x."planCode" having sum(s."orders") > 0 order by "paise" desc, t."name" limit ${limit}`;
}

// All of it together, or null when nothing is known.
export function totalOf(months) {
  if (!months.size) return null;
  return [...months.values()].reduce((sum, m) => ({ paise: sum.paise + m.paise, orders: sum.orders + m.orders }), { paise: 0, orders: 0 });
}

export const lastRollUp = async (db = prisma) => (await db.tenantRollup.aggregate({ _max: { updatedAt: true } }))._max.updatedAt;
