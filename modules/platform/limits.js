import { prisma } from "@/lib/db";

const TEAM = { role: { in: ["owner", "manager", "cashier", "admin", "staff"] }, staffStatus: { not: "disabled" } };

// What a café uses of its plan. This only tells: nothing is refused when a café is over its
// limit. `limit: null` means no limit, or no subscription to take one from.
export async function planUsage(tenantId, db = prisma) {
  const sub = await db.subscription.findUnique({ where: { tenantId }, select: { planCode: true } });
  const plan = sub && (await db.plan.findUnique({ where: { code: sub.planCode }, select: { code: true, name: true, maxBranches: true, maxStaff: true } }));
  const outlets = await db.branch.count({ where: { tenantId, archived: false } });
  const staff = await db.user.count({ where: { tenantId, ...TEAM } });
  return {
    plan: plan ? { code: plan.code, name: plan.name } : null,
    outlets: { used: outlets, limit: plan?.maxBranches ?? null },
    staff: { used: staff, limit: plan?.maxStaff ?? null },
  };
}

// The same counts for many cafés at once: Map(tenantId -> { outlets, staff }).
export async function usageOf(tenantIds, db = prisma) {
  const [outlets, staff] = await Promise.all([
    db.branch.groupBy({ by: ["tenantId"], where: { tenantId: { in: tenantIds }, archived: false }, _count: { _all: true } }),
    db.user.groupBy({ by: ["tenantId"], where: { tenantId: { in: tenantIds }, ...TEAM }, _count: { _all: true } }),
  ]);
  const count = (rows) => new Map(rows.map((r) => [r.tenantId, r._count._all]));
  const o = count(outlets), s = count(staff);
  return new Map(tenantIds.map((id) => [id, { outlets: o.get(id) || 0, staff: s.get(id) || 0 }]));
}
