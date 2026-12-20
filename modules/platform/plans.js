import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { formatINR } from "@/lib/menu";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { withLock } from "@/modules/shared/live";
import { addOnsOf, listPrice, monthlyTotal, outletsText, overLimit, peopleText, readPlanForm } from "./billingRules";
import { usageOf } from "./limits";
import { platformSettings } from "./settings";

const subscribed = { status: { not: "cancelled" } };

// `yearly` is the price a month for cafés that pay once a year.
const shape = (p, cafes = 0) => ({
  code: p.code, name: p.name, price: p.price, yearly: listPrice(p, "annual"), hasYearly: p.annualPrice !== null,
  maxBranches: p.maxBranches, maxStaff: p.maxStaff, addOns: addOnsOf(p), active: p.active, version: p.version, cafes,
});

export async function listPlans() {
  const [plans, counts, { newCafe }] = await Promise.all([
    prisma.plan.findMany({ orderBy: [{ sort: "asc" }, { code: "asc" }] }),
    prisma.subscription.groupBy({ by: ["planCode"], where: subscribed, _count: { _all: true } }),
    platformSettings(),
  ]);
  const on = new Map(counts.map((c) => [c.planCode, c._count._all]));
  return plans.map((p) => ({ ...shape(p, on.get(p.code)), first: p.active && p.code === newCafe.planCode }));
}

// What a save would change, in words: [{ what, from, to }].
function differences(plan, next) {
  const was = shape(plan), will = shape({ ...plan, ...next });
  const extras = (p) => p.addOns.map((a) => `${a.name} ${formatINR(a.price)}`).join(", ") || "None";
  return [
    ["Price a month", formatINR(was.price), formatINR(will.price)],
    ["A month, paid yearly", formatINR(was.yearly), formatINR(will.yearly)],
    ["Outlets", outletsText(was.maxBranches), outletsText(will.maxBranches)],
    ["People", peopleText(was.maxStaff), peopleText(will.maxStaff)],
    ["Add-ons", extras(was), extras(will)],
    ["New cafés can choose it", was.active ? "Yes" : "No", will.active ? "Yes" : "No"],
  ].filter(([, from, to]) => from !== to).map(([what, from, to]) => ({ what, from, to }));
}

async function planOr404(db, code) {
  const plan = await db.plan.findUnique({ where: { code: String(code) } });
  if (!plan) throw notFound("That plan");
  return plan;
}

// Shown before saving: what changes, and every café on the plan with what it goes on paying.
export async function previewPlan(code, body) {
  const plan = await planOr404(prisma, code);
  const next = readPlanForm(body, addOnsOf(plan)), changes = differences(plan, next);
  if (!changes.length) throw new AppError("Nothing has changed yet.");
  const subs = await prisma.subscription.findMany({ where: { planCode: plan.code, ...subscribed }, include: { tenant: { select: { name: true } } }, orderBy: { tenant: { name: "asc" } } });
  const usage = await usageOf(subs.map((s) => s.tenantId));
  return {
    changes,
    cafes: subs.map((s) => {
      const { outlets, staff } = usage.get(s.tenantId);
      const over = [overLimit({ used: outlets, limit: next.maxBranches }) && outletsText(outlets), overLimit({ used: staff, limit: next.maxStaff }) && peopleText(staff)];
      return { id: s.tenantId, name: s.tenant.name, pays: monthlyTotal(s), over: over.filter(Boolean).join(" and ") };
    }),
  };
}

const revision = (plan, createdBy, note = "") => ({
  planCode: plan.code, version: plan.version, price: plan.price, annualPrice: plan.annualPrice, maxBranches: plan.maxBranches, maxStaff: plan.maxStaff,
  features: plan.features, addOns: plan.addOns, note, createdBy,
});

// Saves a new version of a plan for whoever joins from now on. Nobody's agreed price moves.
export const savePlan = (person, code, body) => withLock("plan", String(code), async (tx) => {
  const plan = await planOr404(tx, code);
  if (plan.version !== wholeNumber(body.version, { min: 1 })) throw new AppError("Someone changed this plan a moment ago. Check it and try again.", 409);
  const next = readPlanForm(body, addOnsOf(plan)), changes = differences(plan, next), note = text(body.note, 300);
  if (!changes.length) throw new AppError("Nothing has changed yet.");
  // The version being replaced is written down as well, in case it was never edited before.
  const now = { planCode_version: { planCode: plan.code, version: plan.version } };
  if (!(await tx.planRevision.findUnique({ where: now, select: { id: true } }))) await tx.planRevision.create({ data: revision(plan, "system") });
  const saved = await tx.plan.update({ where: { code: plan.code }, data: { ...next, pricePaise: next.price * 100, version: { increment: 1 } } });
  await tx.planRevision.create({ data: revision(saved, person.id, note) });
  await recordAudit({ tx, person, action: "plan.update", target: plan.code, meta: { version: saved.version, changes, note } });
  return { version: saved.version };
});
