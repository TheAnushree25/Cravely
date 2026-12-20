import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFixtures } from "./fixtures";
import * as readyRoute from "../../app/api/ready/route";
import * as analyticsRoute from "../../app/api/super/analytics/route";
import * as exportRoute from "../../app/api/super/analytics/export/route";
import * as healthRoute from "../../app/api/super/health/route";
import * as messagesRoute from "../../app/api/super/health/messages/route";
import * as statsRoute from "../../app/api/super/stats/route";
import { overview } from "../../modules/platform/analytics/dashboard";
import { rollUp, salesByMonth, topCafes } from "../../modules/platform/analytics/rollup";
import { analytics, inWords } from "../../modules/platform/analytics/service";
import { revenueOf } from "../../modules/platform/billingRules";
import { healthPage, probe, settleMessage, stateOf } from "../../modules/platform/health";
import { parseCsv } from "../../modules/shared/csv";
import { todayIst } from "../../modules/shared/time";

const now = vi.hoisted(() => ({ session: null }));
vi.mock("next-auth", () => ({ default: () => {}, getServerSession: async () => now.session }));
vi.mock("@/lib/tenant", () => ({ getHostTenant: async () => null }));

const { prisma, a, a1, owner } = await makeFixtures();
afterAll(() => prisma.$disconnect());

const MIN = 60_000, DAY = 86_400_000;
const as = async (platformRole) => {
  const email = `${platformRole}-${randomUUID()}@cravely.test`;
  const user = await prisma.user.create({ data: { email, name: platformRole, password: "x", role: "superadmin", platformRole, staffStatus: "active" } });
  now.session = { user: { id: user.id, email, epoch: 0, signedInAt: Date.now(), audience: "platform", tenantId: null } };
  return { id: user.id, name: platformRole, email, role: platformRole };
};
const get = (route, path = "/x") => route.GET(new Request(`http://localhost${path}`));
const post = (route, body = {}) => route.POST(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) }));
const check = (page, name) => page.checks.find((c) => c.name === name);

const guest = await prisma.user.create({ data: { tenantId: a.id, name: "Asha", email: `${randomUUID()}@test.app`, password: "x", role: "customer", guest: true } });
const ist = (s) => new Date(`${s.replace(" ", "T")}:00+05:30`);
const order = (data) => prisma.order.create({ data: { tenantId: a.id, branchId: a1.id, userId: guest.id, subtotal: 100, tax: 0, reward: 0, total: 100, status: "completed", paymentStatus: "paid", ...data } });
const sale = (at, rupees, more) => order({ subtotal: rupees, total: rupees, createdAt: at, paidAt: at, ...more });
const failedMessage = async (lastError = "Delivery failed") => {
  const { id: orderId } = await order({ orderNo: "1042", createdAt: new Date(), paidAt: new Date() });
  return prisma.outboxEvent.create({ data: { tenantId: a.id, cause: randomUUID(), type: "order.notify", payload: JSON.stringify({ orderId }), attempts: 9, failedAt: new Date(), lastError } });
};

// Every test looks at checks of its own. Nothing else writes to this table.
beforeEach(() => prisma.healthProbe.deleteMany());
afterEach(() => vi.unstubAllEnvs());

describe("a message that couldn't be sent", () => {
  it("is shown with its café and the reason, and goes out again once", async () => {
    const person = await as("support");
    await as("ops");
    const event = await failedMessage();
    await probe();
    const page = await healthPage();
    expect(page).toMatchObject({ state: "bad" });
    expect(check(page, "failed")).toMatchObject({ state: "bad", todo: expect.stringContaining("Try each one again") });
    expect(page.failed.rows.find((r) => r.id === event.id)).toMatchObject({ cafe: "Alpha Cafe", about: "Order 1042", tries: 9, why: expect.stringContaining("WhatsApp didn't accept it") });

    const answers = await Promise.all([post(messagesRoute, { id: event.id, act: "retry" }), post(messagesRoute, { id: event.id, act: "retry" })]);
    expect(answers.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.outboxEvent.findUnique({ where: { id: event.id } })).toMatchObject({ failedAt: null, completedAt: null, attempts: 0 });
    expect((await healthPage()).failed.rows.some((r) => r.id === event.id)).toBe(false);
    expect(await prisma.auditLog.count({ where: { action: "health.retry", tenantId: a.id, meta: { contains: event.id } } })).toBe(1);
    await expect(settleMessage(person, "nothing", "retry")).rejects.toMatchObject({ status: 404 });
  });

  it("can be dropped, and one that may have gone out is freed only by a person", async () => {
    await as("owner");
    const dropped = await failedMessage(), unclear = await failedMessage("Check ambiguous delivery before retrying");
    expect((await post(messagesRoute, { id: dropped.id, act: "drop" })).status).toBe(200);
    expect((await post(messagesRoute, { id: dropped.id, act: "retry" })).status).toBe(409);
    expect((await post(messagesRoute, { id: unclear.id, act: "burn" })).status).toBe(400);
    const id = `paid-${JSON.parse(unclear.payload).orderId}`;
    await prisma.message.create({ data: { id, status: "queued", tenantId: a.id, userId: guest.id, kind: "trigger", to: "919800000000", body: "Thank you" } });
    expect((await post(messagesRoute, { id: unclear.id, act: "retry" })).status).toBe(200);
    expect((await prisma.message.findUnique({ where: { id } })).status).toBe("failed");
  });
});

describe("what a check says", () => {
  it("never checked, fine, out of date and not set up are four different things", async () => {
    const before = await healthPage();
    expect(before).toMatchObject({ state: "unknown", at: null });
    expect(new Set(before.checks.map((c) => c.state))).toEqual(new Set(["unknown"]));

    const at = new Date();
    await prisma.jobRun.upsert({ where: { id: "ok:test-job" }, update: { createdAt: at }, create: { id: "ok:test-job", name: "test-job", createdAt: at } });
    await probe({ now: at });
    const page = await healthPage({ now: at });
    expect(check(page, "database")).toMatchObject({ state: "good", history: [{ ok: true }] });
    expect(check(page, "sms")).toMatchObject({ state: "off", detail: "Not set up." });
    expect(JSON.stringify(page)).not.toContain(process.env.DATABASE_URL);

    const later = await healthPage({ now: new Date(at.getTime() + 16 * MIN) });
    expect(later.state).toBe("stale");
    expect(check(later, "database").state).toBe("stale");
    expect(stateOf(undefined)).toBe("unknown");
  });

  it("notices a job that failed since its last good run, and when nothing runs at all", async () => {
    const at = new Date(), name = `job-${randomUUID()}`, ago = (mins) => new Date(at.getTime() - mins * MIN);
    await prisma.jobRun.createMany({ data: [{ id: `ok:${name}`, name, createdAt: ago(10) }, { id: `failed:${name}`, name, ok: false, detail: "Timed out", createdAt: ago(5) }] });
    await probe({ now: at });
    const page = await healthPage({ now: at });
    expect(check(page, "jobs")).toMatchObject({ state: "bad", detail: expect.stringContaining("failed") });
    expect(page.jobs.find((j) => j.name === name)).toMatchObject({ failing: true, error: "Timed out" });

    await prisma.jobRun.update({ where: { id: `ok:${name}` }, data: { createdAt: ago(1) } });
    const tomorrow = new Date(at.getTime() + DAY);
    await probe({ now: tomorrow });
    const next = await healthPage({ now: tomorrow });
    expect(next.jobs.find((j) => j.name === name).failing).toBe(false);
    expect(check(next, "jobs").detail).toMatch(/^Nothing has run since/);
    await prisma.jobRun.deleteMany({ where: { name } });
  });

  it("counts a payment as stuck only while its order is open", async () => {
    const old = new Date(Date.now() - 2 * 60 * MIN), count = async () => { await prisma.healthProbe.deleteMany(); await probe(); return Number.parseInt(check(await healthPage(), "open").detail, 10) || 0; };
    const before = await count();
    const open = await order({ status: "placed", paymentStatus: "pending", createdAt: old });
    await prisma.paymentAttempt.create({ data: { orderId: open.id, tenantId: a.id, amountPaise: 10_000, status: "pending", createdAt: old } });
    expect(await count()).toBe(before + 1);
    await prisma.order.update({ where: { id: open.id }, data: { status: "cancelled" } });
    expect(await count()).toBe(before);
  });
});

describe("café sales by day", () => {
  it("come out the same however often they are counted, follow late cancellations and include today", async () => {
    const at = ist("2026-11-20 13:00"), today = todayIst(at);
    const first = await sale(ist("2026-10-31 23:59"), 300), late = await sale(ist("2026-11-01 00:00"), 200, { totalPaise: 20_050 });
    await sale(ist("2026-11-19 10:00"), 50);
    await sale(ist("2026-11-19 11:00"), 999, { voidedAt: ist("2026-11-19 11:05") });
    await sale(ist("2026-11-19 12:00"), 999, { paymentStatus: "pending", paidAt: null });
    const mine = () => prisma.tenantRollup.findMany({ where: { tenantId: a.id }, orderBy: { date: "asc" }, select: { date: true, gmvPaise: true, orders: true } });

    await prisma.tenantRollup.deleteMany({}); // the catch-up starts at the last count, so none may be left over
    await rollUp({ now: at });
    const once = await mine();
    expect(once[0]).toEqual({ date: "2026-10-31", gmvPaise: 30_000, orders: 1 });
    expect(once[1]).toEqual({ date: "2026-11-01", gmvPaise: 20_050, orders: 1 });
    expect(once[2]).toEqual({ date: "2026-11-02", gmvPaise: 0, orders: 0 });
    expect(once.at(-1).date).toBe(today);
    expect(once).toHaveLength(21);
    await rollUp({ now: at });
    expect(await mine()).toEqual(once);

    // A refund three weeks later takes the bill out of the day it was paid on.
    await prisma.order.update({ where: { id: late.id }, data: { status: "cancelled", cancelledAt: ist("2026-11-20 12:00") } });
    await rollUp({ now: at });
    expect((await mine())[1]).toEqual({ date: "2026-11-01", gmvPaise: 0, orders: 0 });

    // Today is counted as it happens, the job doesn't have to run first.
    await sale(ist("2026-11-20 12:30"), 70);
    const top = (await topCafes("2026-10-31", today, { now: at, limit: 1000 })).find((c) => c.id === a.id);
    expect(top).toMatchObject({ name: "Alpha Cafe", paise: 30_000 + 5_000 + 7_000, orders: 3 });

    // Nothing ran for a week: the rest of that day and the days since are caught up with.
    await sale(ist("2026-11-20 21:00"), 30);
    await sale(ist("2026-11-24 09:00"), 40);
    await rollUp({ now: ist("2026-11-28 09:00") });
    const caught = new Map((await mine()).map((r) => [r.date, r.gmvPaise]));
    expect([caught.get("2026-11-20"), caught.get("2026-11-24"), caught.get("2026-11-27")]).toEqual([10_000, 4_000, 0]);
    expect((await salesByMonth("2026-01-01", "2026-01-31", { now: at })).get("2026-01")).toBeUndefined();
    expect(first.paidAt).toEqual(ist("2026-10-31 23:59"));
  });
});

describe("recurring income", () => {
  it("matches the subscriptions, adds up month by month and can be downloaded", async () => {
    await as("finance");
    const plan = await prisma.plan.create({ data: { code: `g-${randomUUID()}`, name: "Growth", price: 4999 } });
    await prisma.subscription.create({ data: { tenantId: a.id, planCode: plan.code, status: "active", price: 4999, startedAt: new Date(Date.now() - 40 * DAY) } });
    const { income, rows } = await analytics("12"), subs = await prisma.subscription.findMany();
    expect(income.paise).toBe(subs.reduce((sum, s) => sum + revenueOf(s), 0) * 100);
    for (const [i, r] of rows.entries()) {
      expect(r.opening + r.new + r.expansion + r.reactivation + r.contraction + r.churn).toBe(r.closing);
      if (i) expect(r.opening).toBe(rows[i - 1].closing);
    }
    const file = await get(exportRoute, "/x?months=3");
    const [head, ...lines] = parseCsv((await file.text()).replace("\uFEFF", ""));
    expect(lines).toHaveLength(3);
    expect(Number(lines.at(-1)[head.indexOf("Monthly income at the end")])).toBe(income.paise / 100);
    expect(await prisma.auditLog.count({ where: { actorId: now.session.user.id, action: "analytics.export" } })).toBe(1);
  });

  it("sends only totals to the AI account", async () => {
    vi.stubEnv("KEY_ENCRYPTION_KEY", "");
    await prisma.platformSetting.upsert({ where: { key: "ai.key" }, update: { value: "sk-test" }, create: { key: "ai.key", value: "sk-test", updatedBy: "test" } });
    let sent = "";
    const lines = await inWords(await as("ops"), "3", { ask: async (_, facts) => { sent = facts; return "- One.\n2. Two.\n\nThree.\nFour."; } });
    await prisma.platformSetting.delete({ where: { key: "ai.key" } });
    expect(lines).toEqual(["One.", "Two.", "Three."]);
    expect(sent).not.toMatch(/Alpha Cafe|@/);
  });
});

describe("who may see what", () => {
  it("keeps each part to the roles that have it", async () => {
    // The dashboard, the analytics, their download, the health page, "check now" and a message that doesn't exist.
    const ways = [
      ["support", [200, 403, 403, 200, 403, 403]],
      ["finance", [200, 200, 200, 403, 403, 403]],
      ["readonly", [200, 200, 200, 200, 403, 403]],
      ["ops", [200, 200, 200, 200, 200, 404]],
    ];
    for (const [role, expected] of ways) {
      await as(role);
      const got = await Promise.all([get(statsRoute), get(analyticsRoute), get(exportRoute), get(healthRoute), post(healthRoute), post(messagesRoute, { id: "nothing", act: "drop" })]);
      expect([role, ...got.map((r) => r.status)]).toEqual([role, ...expected]);
    }
    now.session = { user: { id: owner.id, epoch: 0, signedInAt: Date.now(), audience: "staff", tenantId: a.id } };
    for (const route of [statsRoute, analyticsRoute, healthRoute]) expect([401, 403]).toContain((await get(route)).status);
    now.session = null;
    expect((await get(statsRoute)).status).toBe(401);
  }, 30_000);

  it("fills the overview with what the role may open, and links to it", async () => {
    const at = new Date(), quiet = await prisma.tenant.create({ data: { name: "Quiet Cafe", slug: `q-${randomUUID()}`, status: "active", createdAt: new Date(at - 30 * DAY) } });
    await prisma.ticket.create({ data: { tenantId: quiet.id, subject: "The till is stuck", status: "open", openedBy: "Asha", dueAt: new Date(at - MIN) } });
    await prisma.platformInvoice.create({ data: { no: `T-${randomUUID()}`, tenantId: quiet.id, planCode: "starter", amount: 1000, tax: 180, total: 1180, paid: 180, periodStart: new Date(at - 40 * DAY), periodEnd: new Date(at - 10 * DAY), dueAt: new Date(at - DAY) } });

    const support = await overview({ role: "support" }, at), links = support.todo.map((t) => t.href).join(" ");
    expect(support.income).toBeNull();
    expect(support.figures.map((f) => f.href)).toEqual(["/super/billing", "/super/cafes?state=active", "/super/support"]);
    expect(links).toMatch(/\/super\/support/);
    expect(links).toMatch(/\/super\/billing/);
    expect(links).toMatch(/\/super\/cafes/);
    expect(links).not.toMatch(/\/super\/leads/);

    const finance = await overview({ role: "finance" }, at);
    expect(finance.income.line).toHaveLength(12);
    expect(finance.todo.map((t) => t.href).join(" ")).not.toMatch(/support|health|leads/);
  });
});

describe("is the app ready", () => {
  it("answers yes on an up to date database, and says nothing more when it isn't", async () => {
    vi.stubEnv("NEXTAUTH_SECRET", "test");
    const yes = await readyRoute.GET();
    expect([yes.status, await yes.json()]).toEqual([200, { status: "ready" }]);
    vi.stubEnv("NEXTAUTH_SECRET", "");
    const no = await readyRoute.GET();
    expect([no.status, await no.json()]).toEqual([503, { status: "unavailable" }]);
  });
});
