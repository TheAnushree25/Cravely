import { parseTiers, tierFor } from "@/lib/loyalty";
import { bought } from "@/modules/customers/directory";

const DAY = 86_400_000;

export const cafeName = (cafe) => cafe.storeName || cafe.name;

// Everybody a café may write to: they allow messages and we have their number. With what the
// groups and the placeholders need to know about them.
export async function audience(db, tenantId, now = new Date()) {
  const cafe = await db.tenant.findUnique({ where: { id: tenantId }, select: { tiers: true } });
  const cheapest = (await db.reward.aggregate({ where: { tenantId, active: true }, _min: { cost: true } }))._min.cost;
  const people = await db.$queryRaw`
    select u."id", u."name", u."phone", u."points", u."createdAt", coalesce(s."orders", 0) as "orders", s."last"
    from "User" u left join (${bought({ tenantId })}) s on s."userId" = u."id"
    where u."tenantId" = ${tenantId} and u."role" = 'customer' and u."waOptIn" and u."phone" <> ''
    order by s."last" desc nulls last, u."id"`;
  const tiers = parseTiers(cafe.tiers);
  return people.map((p) => ({
    id: p.id, name: p.name || "", phone: p.phone, points: p.points, orders: p.orders, tier: tierFor(p.points, tiers).name,
    toReward: cheapest === null ? null : Math.max(0, cheapest - p.points),
    daysAway: p.last ? Math.floor((now - p.last) / DAY) : null, daysHere: Math.floor((now - p.createdAt) / DAY),
  }));
}
