import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { makeFixtures } from "./fixtures";
import * as planRoute from "../../app/api/admin/subscription/route";
import * as pdfRoute from "../../app/api/admin/subscription/invoices/[id]/pdf/route";
import { audienceForRole } from "../../modules/access/sessions";
import { cafePlan, issueInvoice } from "../../modules/platform/billing";
import { addMonths } from "../../modules/platform/billingRules";
import { planUsage } from "../../modules/platform/limits";
import { listPlans, previewPlan, savePlan } from "../../modules/platform/plans";
import { cancelSubscription, changeTerms, extendTrial, listSubscriptions, restartSubscription, startPaying, startSubscription, subscriptionOf } from "../../modules/platform/subscriptions";
import { addDays, todayIst } from "../../modules/shared/time";

const now = vi.hoisted(() => ({ session: null, cafe: null }));
vi.mock("next-auth", () => ({ default: () => {}, getServerSession: async () => now.session }));
vi.mock("@/lib/tenant", () => ({ getHostTenant: async () => now.cafe }));

const fx = await makeFixtures();
const { prisma } = fx;
afterAll(() => prisma.$disconnect());

const today = todayIst(), person = { id: "finance", name: "Fin", email: "fin@cravely.test", role: "finance" };
const makePlan = (data) => prisma.plan.create({ data: { code: `p-${randomUUID()}`, name: "Plan", ...data } });
const small = await makePlan({ name: "Small", price: 1999, maxBranches: 1, maxStaff: 5 });
const big = await makePlan({ name: "Big", price: 4999, annualPrice: 50400, addOns: '[{"key":"sms","name":"SMS","price":500}]' });
const start = (tenantId, over) => prisma.$transaction((tx) => startSubscription(tx, { tenantId, planCode: small.code, person, ...over }));
async function cafe(over) {
  const made = await prisma.tenant.create({ data: { name: `Cafe ${randomUUID()}`, slug: `s-${randomUUID()}` } });
  if (over !== null) await start(made.id, over);
  return made;
}
const stored = (tenantId) => prisma.subscription.findUnique({ where: { tenantId } });
const moves = async (tenantId) => {
  const turn = (m) => Number(m.sourceKey.split(":")[1]);
  return (await prisma.revenueMove.findMany({ where: { tenantId } })).sort((a, b) => turn(a) - turn(b));
};

describe("a café's subscription", () => {
  it("starts once, on a plan that is offered", async () => {
    const c = await cafe(null), old = await makePlan({ price: 1, active: false });
    await expect(start(c.id, { planCode: "nothing" })).rejects.toThrow("Choose a plan");
    await expect(start(c.id, { planCode: old.code })).rejects.toThrow("no longer offered");
    await expect(start(c.id, { trialDays: 500 })).rejects.toMatchObject({ status: 400 });
    await expect(start(c.id, { cycle: "weekly" })).rejects.toMatchObject({ status: 400 });
    const tries = await Promise.allSettled([start(c.id, { trialDays: 14 }), start(c.id, { trialDays: 14 })]);
    expect(tries.map((t) => t.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(tries.find((t) => t.reason).reason.status).toBe(409);
    const sub = await stored(c.id);
    expect(sub).toMatchObject({ status: "trialing", price: 1999, pricePaise: 199900, version: 1, renewsAt: null });
    expect(todayIst(sub.trialEndsAt)).toBe(addDays(today, 14));
    expect((await moves(c.id)).map((m) => [m.kind, m.delta])).toEqual([["new", 0]]);
    expect(await prisma.auditLog.count({ where: { tenantId: c.id, action: "subscription.start" } })).toBe(1);
  });

  it("writes one movement per change, and together they are what the café pays", async () => {
    const c = await cafe({ trialDays: 14 });
    await prisma.tenant.update({ where: { id: c.id }, data: { status: "trial" } });
    let version = 1;
    const step = async (change, body) => { ({ version } = await change(person, c.id, { version, ...body })); };
    await step(startPaying);
    expect(await prisma.tenant.findUnique({ where: { id: c.id } })).toMatchObject({ status: "active" });
    await step(changeTerms, { planCode: big.code });
    await step(changeTerms, { addOns: ["sms"] });
    await step(changeTerms, { price: 4500 });
    await step(cancelSubscription, { reason: "Closed for the season" });
    await expect(changeTerms(person, c.id, { version, planCode: small.code })).rejects.toMatchObject({ status: 409 });
    await step(restartSubscription, { planCode: small.code, addOns: [] });
    const all = await moves(c.id);
    expect(all.map((m) => [m.kind, m.delta])).toEqual([
      ["new", 0], ["new", 1999], ["expansion", 3000], ["expansion", 500], ["contraction", -499], ["churn", -5000], ["reactivation", 1999],
    ]);
    expect(all.reduce((sum, m) => sum + m.delta, 0)).toBe((await subscriptionOf(c.id)).subscription.monthly);
    expect(await prisma.tenant.findUnique({ where: { id: c.id } })).toMatchObject({ plan: small.code });
  });

  it("refuses a change made on an older picture, and one that changes nothing", async () => {
    const c = await cafe();
    const tries = await Promise.allSettled([changeTerms(person, c.id, { version: 1, planCode: big.code }), changeTerms(person, c.id, { version: 1, price: 1500 })]);
    expect(tries.map((t) => t.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(tries.find((t) => t.reason).reason.status).toBe(409);
    await expect(cancelSubscription(person, c.id, { version: 1, reason: "x" })).rejects.toMatchObject({ status: 409 });
    await expect(changeTerms(person, c.id, { version: 2 })).rejects.toMatchObject({ status: 400 });
    expect(await moves(c.id)).toHaveLength(2);
    expect((await stored(c.id)).version).toBe(2);
  });

  it("keeps an agreed price when the plan gets a new one, until it is changed on purpose", async () => {
    const plan = await makePlan({ price: 3000, maxStaff: 5 }), c = await cafe({ planCode: plan.code });
    await prisma.branch.createMany({ data: ["A", "B"].map((code) => ({ tenantId: c.id, name: code, code })) });
    const form = { price: 3500, yearly: 3200, maxBranches: 1, maxStaff: "", addOns: [], note: "New year" };
    expect(await previewPlan(plan.code, form)).toMatchObject({ cafes: [{ id: c.id, pays: 3000, over: "2 outlets" }] });
    expect(await savePlan(person, plan.code, { ...form, version: 1 })).toEqual({ version: 2 });
    await expect(savePlan(person, plan.code, { ...form, price: 1, version: 1 })).rejects.toMatchObject({ status: 409 });
    expect((await subscriptionOf(c.id)).subscription.price).toBe(3000);
    expect((await stored((await cafe({ planCode: plan.code })).id)).price).toBe(3500);
    expect((await listPlans()).find((p) => p.code === plan.code)).toMatchObject({ price: 3500, yearly: 3200, cafes: 2, version: 2 });
    const revisions = await prisma.planRevision.findMany({ where: { planCode: plan.code }, orderBy: { version: "asc" } });
    expect(revisions.map((r) => [r.version, r.price, r.note])).toEqual([[1, 3000, ""], [2, 3500, "New year"]]);
    await changeTerms(person, c.id, { version: 1, cycle: "annual" });
    expect(await stored(c.id)).toMatchObject({ cycle: "annual", price: 3200, pricePaise: 320000 });
  });

  it("says when a trial is over, and switches nothing off by itself", async () => {
    const c = await cafe({ trialDays: 3 }), state = async () => (await subscriptionOf(c.id)).subscription.state;
    const found = async (filter) => (await listSubscriptions({ state: filter, q: c.name })).total;
    await prisma.subscription.update({ where: { tenantId: c.id }, data: { trialEndsAt: new Date(Date.now() - 1000) } });
    expect([await state(), await found("trial_over"), await found("trialing")]).toEqual(["trial_over", 1, 0]);
    expect(await cafePlan(c.id)).toMatchObject({ plan: { state: "trial_over" }, next: null, due: null });
    expect(await prisma.tenant.findUnique({ where: { id: c.id } })).toMatchObject({ status: "active" });
    await expect(issueInvoice(person, { tenantId: c.id, from: today, dueOn: today, key: randomUUID() })).rejects.toMatchObject({ status: 409 });
    await expect(extendTrial(person, c.id, { version: 1, until: addDays(today, -1) })).rejects.toMatchObject({ status: 400 });
    await extendTrial(person, c.id, { version: 1, until: addDays(today, 7) });
    expect(await cafePlan(c.id)).toMatchObject({ plan: { state: "trialing" }, next: { on: addDays(today, 8), total: 2359, begun: false } });
  });

  it("counts what a café uses of its plan, without people who left and outlets that closed", async () => {
    expect(await planUsage(fx.a.id)).toEqual({ plan: null, outlets: { used: 2, limit: null }, staff: { used: 2, limit: null } });
    await start(fx.a.id);
    expect(await planUsage(fx.a.id)).toEqual({ plan: { code: small.code, name: "Small" }, outlets: { used: 2, limit: 1 }, staff: { used: 2, limit: 5 } });
    await prisma.branch.update({ where: { id: fx.a2.id }, data: { archived: true } });
    expect((await planUsage(fx.a.id)).outlets.used).toBe(1);
  });
});

describe("the café's own page", () => {
  const signIn = (user, serving) => {
    now.cafe = serving;
    now.session = { user: { id: user.id, epoch: user.sessionEpoch, signedInAt: Date.now(), audience: audienceForRole(user.role), tenantId: user.tenantId } };
  };
  const open = (handler, id) => handler(new Request("http://alpha.test/x"), { params: Promise.resolve({ id }) });

  it("shows the owner their own plan and invoices and nobody else's, also while suspended", async () => {
    await start(fx.b.id);
    const bill = (tenantId) => issueInvoice(person, { tenantId, from: today, dueOn: addDays(today, 5), key: randomUUID() });
    const mine = await bill(fx.a.id), theirs = await bill(fx.b.id);
    signIn(fx.owner, fx.a);
    const page = await (await open(planRoute.GET)).json();
    expect(page).toMatchObject({
      suspended: false, plan: { name: "Small", state: "active", monthly: 1999 }, due: { open: mine.total, count: 1, first: { no: mine.no } },
      next: { on: addMonths(today, 1), total: mine.total, begun: false },
    });
    expect(page.invoices.map((i) => i.id)).toEqual([mine.id]);
    expect((await open(pdfRoute.GET, theirs.id)).status).toBe(404);

    signIn(fx.owner, await prisma.tenant.update({ where: { id: fx.a.id }, data: { status: "suspended" } }));
    expect(await (await open(planRoute.GET)).json()).toMatchObject({ suspended: true });
    const file = await open(pdfRoute.GET, mine.id);
    expect([file.status, file.headers.get("content-type")]).toEqual([200, "application/pdf"]);
    expect(await prisma.activityLog.count({ where: { tenantId: fx.a.id, action: "subscription.invoice", target: mine.no } })).toBe(1);
  });

  it("is closed to a cashier and to another café's address", async () => {
    signIn(fx.cashier, fx.a);
    expect([(await open(planRoute.GET)).status, (await open(pdfRoute.GET, "x")).status]).toEqual([403, 403]);
    signIn(fx.owner, fx.b);
    expect((await open(planRoute.GET)).status).toBe(403);
  });
});
