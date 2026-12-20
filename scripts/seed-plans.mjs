// Creates the plans and gives every café without a subscription one at the list price.
// Only adds what is missing, so it is safe to run again: node scripts/seed-plans.mjs
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const PLANS = [
  { code: "starter", name: "Starter", price: 1999, maxBranches: 1, maxStaff: 5, sort: 1 },
  { code: "growth", name: "Growth", price: 4999, maxBranches: 3, maxStaff: 20, sort: 2 },
  { code: "enterprise", name: "Enterprise", price: 9999, maxBranches: null, maxStaff: null, sort: 3 },
];
const TRIAL_DAYS = 14;
const DAY = 86_400_000, INDIA = 330 * 60_000;

// The same moments the app works with: India midnight, and the last moment of a day.
const midnight = (at) => new Date(Math.floor((at.getTime() + INDIA) / DAY) * DAY - INDIA);
const trialEnd = (from) => new Date(midnight(from).getTime() + (TRIAL_DAYS + 1) * DAY - 1);
function monthOn(from) {
  const d = new Date(midnight(from).getTime() + INDIA), day = d.getUTCDate();
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0)).getUTCDate();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, Math.min(day, last)) - INDIA);
}

async function main() {
  let plans = 0, started = 0, opened = 0;
  for (const plan of PLANS) {
    if (await prisma.plan.findUnique({ where: { code: plan.code } })) continue;
    const { code, price, maxBranches, maxStaff } = plan;
    await prisma.$transaction([
      prisma.plan.create({ data: { ...plan, pricePaise: price * 100 } }),
      prisma.planRevision.create({ data: { planCode: code, version: 1, price, maxBranches, maxStaff, features: "[]", addOns: "[]", note: "First version", createdBy: "system" } }),
    ]);
    plans++;
  }

  const now = new Date();
  const known = new Map((await prisma.plan.findMany()).map((p) => [p.code, p]));
  for (const cafe of await prisma.tenant.findMany({ where: { subscription: null }, select: { id: true, plan: true, status: true } })) {
    const plan = known.get(cafe.plan) || known.get("growth"), trial = cafe.status === "trial";
    const sub = { tenantId: cafe.id, planCode: plan.code, price: plan.price, pricePaise: plan.price * 100, startedAt: now };
    await prisma.$transaction(async (tx) => {
      const made = await tx.subscription.create({ data: { ...sub, ...(trial ? { status: "trialing", trialEndsAt: trialEnd(now) } : { status: "active", renewsAt: monthOn(now) }) } });
      await tx.revenueMove.create({ data: { tenantId: cafe.id, kind: "new", delta: trial ? 0 : plan.price, planCode: plan.code, sourceKey: `${made.id}:1`, at: now } });
      if (cafe.plan !== plan.code) await tx.tenant.update({ where: { id: cafe.id }, data: { plan: plan.code } });
    });
    started++;
  }

  // Subscriptions from before revenue was written down get their first entry, so the sum fits.
  for (const sub of await prisma.subscription.findMany({ where: { tenant: { revenueMoves: { none: {} } } } })) {
    const paying = ["active", "past_due"].includes(sub.status);
    const extras = JSON.parse(sub.addOns || "[]").reduce((sum, a) => sum + a.price, 0);
    await prisma.revenueMove.create({ data: { tenantId: sub.tenantId, kind: "new", delta: paying ? sub.price + extras : 0, planCode: sub.planCode, sourceKey: `${sub.id}:1`, at: sub.startedAt } });
    opened++;
  }
  console.log(`${plans} plans, ${started} subscriptions and ${opened} opening entries added.`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
