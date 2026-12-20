import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { makeFixtures } from "./fixtures";
import { cancel, history, mark, newsFor, publish, publishDue, reach } from "../../modules/platform/announcements";
import { NOBODY } from "../../modules/platform/announcementRules";
import { addDays, istInstant, todayIst } from "../../modules/shared/time";

const { prisma, a, b, owner, cashier, disabled } = await makeFixtures();
afterAll(() => prisma.$disconnect());

const omar = { id: "omar", name: "Omar", email: "omar@cravely.test", role: "ops" };
const join = (tenant, role, extra) => prisma.user.create({ data: { tenantId: tenant.id, role, name: role, email: `${randomUUID()}@test.app`, password: "x", ...extra } });
const binu = await join(b, "owner");
const gate = (user, tenant = a) => ({ tenantId: tenant.id, staff: { id: user.id, name: user.name, role: user.role }, branchIds: null });

// Only ever to the cafés of this file, because the database keeps what earlier runs left.
const letter = (extra) => ({ who: "cafes", cafes: `${a.id},${b.id}`, people: "team", title: "Planned maintenance", body: "Sunday from 2 to 4 am.", when: "now", requestId: randomUUID(), ...extra });
const go = async (extra) => { const body = letter(extra); return publish(omar, { ...body, reach: await reach(body) }); };
const tomorrow = { when: "later", date: addDays(todayIst(), 1), time: "09:00" }, at = istInstant(tomorrow.date, 9 * 60);
const row = (id) => prisma.announcement.findUnique({ where: { id }, include: { targets: true, receipts: true } });
const gets = async (user, id, tenant) => (await newsFor(gate(user, tenant))).some((n) => n.id === id);

describe("who gets an announcement", () => {
  it("is written down when it goes out", async () => {
    const sent = await go();
    expect(sent).toMatchObject({ people: 3, cafes: 2 });
    const newcomer = await join(a, "manager");
    expect((await row(sent.id)).targets.map((t) => t.userId).sort()).toEqual([owner.id, cashier.id, binu.id].sort());
    expect(await Promise.all([gets(owner, sent.id), gets(cashier, sent.id), gets(binu, sent.id, b)])).toEqual([true, true, true]);
    expect(await Promise.all([gets(newcomer, sent.id), gets(disabled, sent.id), gets(owner, sent.id, b)])).toEqual([false, false, false]);
    expect((await go({ people: "owners" })).people).toBe(2);
  });

  it("has to be confirmed again when it changed since it was counted", async () => {
    const body = letter(), counted = await reach(body);
    await join(b, "cashier");
    const now = { people: counted.people + 1, cafes: 2 };
    await expect(publish(omar, { ...body, reach: counted })).rejects.toMatchObject({ status: 409, extra: { reach: now } });
    expect(await prisma.announcement.count({ where: { requestId: body.requestId } })).toBe(0);
    expect(await publish(omar, { ...body, reach: now })).toMatchObject(now);
    await expect(publish(omar, letter({ cafes: "nobody", reach: { people: 0, cafes: 0 } }))).rejects.toMatchObject({ status: 400 });
  });

  it("follows plans, trials and late payments", async () => {
    const planCode = `p-${randomUUID().slice(0, 8)}`, groups = ["trialing", "active", "past_due", `plan:${planCode}`];
    const count = async () => Promise.all(groups.map(async (who) => (await reach({ who, people: "owners" })).cafes));
    const start = await count(), more = async () => (await count()).map((n, i) => n - start[i]);
    const now = Date.now(), invoice = { tenantId: b.id, planCode, periodStart: new Date(now), periodEnd: new Date(now), amount: 1, tax: 0, total: 1 };
    const sub = (data) => prisma.subscription.update({ where: { tenantId: b.id }, data });
    await prisma.subscription.create({ data: { tenantId: b.id, planCode, price: 0, status: "trialing", trialEndsAt: new Date(now + 86_400_000) } });
    expect(await more()).toEqual([1, 0, 0, 1]);
    await sub({ trialEndsAt: new Date(now - 1000) });
    expect(await more()).toEqual([0, 0, 0, 1]);
    await sub({ status: "active" });
    expect(await more()).toEqual([0, 1, 0, 1]);
    await prisma.platformInvoice.create({ data: { ...invoice, no: randomUUID(), dueAt: new Date(now - 1000) } });
    expect(await more()).toEqual([0, 0, 1, 1]);
    await prisma.tenant.update({ where: { id: b.id }, data: { status: "suspended" } });
    expect(await more()).toEqual([0, 0, 0, 0]);
    await prisma.tenant.update({ where: { id: b.id }, data: { status: "active" } });
    await sub({ status: "cancelled" });
    expect(await more()).toEqual([0, 0, 0, 0]);
  });
});

describe("sending", () => {
  it("gives the first answer when the same request comes twice", async () => {
    const body = letter(), request = { ...body, reach: await reach(body) };
    const [first, second] = await Promise.all([publish(omar, request), publish(omar, request)]);
    expect(second).toEqual(first);
    await join(b, "cashier"); // a late retry isn't asked to confirm again
    expect(await publish(omar, request)).toEqual(first);
    expect(await prisma.announcement.count({ where: { requestId: body.requestId } })).toBe(1);
    await expect(publish(omar, { ...request, title: "Other words" })).rejects.toMatchObject({ status: 409 });
  });

  it("goes out at its time, once, to the people who work there by then", async () => {
    const leaver = await join(a, "cashier"), { id, people } = await go(tomorrow);
    await prisma.user.update({ where: { id: leaver.id }, data: { staffStatus: "disabled" } });
    const newcomer = await join(b, "manager");

    await publishDue({ db: prisma, now: new Date(at - 1) });
    expect((await row(id)).targets).toEqual([]);
    expect(await gets(owner, id)).toBe(false);

    await Promise.all([1, 2, 3].map(() => publishDue({ db: prisma, now: at })));
    const got = (await row(id)).targets.map((t) => t.userId);
    expect(got).toHaveLength(people); // one left and one came
    expect(got).toContain(newcomer.id);
    expect(got).not.toContain(leaver.id);
    expect(await prisma.auditLog.count({ where: { action: "announcement.publish", meta: { contains: id } } })).toBe(1);
    expect(await publishDue({ db: prisma, now: at })).toBeUndefined();
  });

  it("refuses a time that has passed, but not the retry of one that was in time", async () => {
    const body = letter(tomorrow), request = { ...body, reach: await reach(body) };
    const { id } = await publish(omar, request);
    expect((await publish(omar, request, new Date(+at + 60_000))).id).toBe(id);
    await expect(publish(omar, { ...request, requestId: randomUUID() }, at)).rejects.toMatchObject({ status: 400 });
    await cancel(omar, id);
  });

  it("calls itself off when nobody is left", async () => {
    const c = await prisma.tenant.create({ data: { name: "Gamma Cafe", slug: `gamma-${randomUUID()}` } }), only = await join(c, "owner");
    const { id } = await go({ ...tomorrow, cafes: c.id });
    await prisma.user.update({ where: { id: only.id }, data: { staffStatus: "disabled" } });
    await publishDue({ db: prisma, now: at });
    expect(await row(id)).toMatchObject({ cancelledAt: at, cancelledBy: NOBODY, reachUsers: 0, targets: [] });
  });
});

describe("cancelling", () => {
  it("stops a scheduled one for good and keeps the first record", async () => {
    const { id } = await go(tomorrow);
    expect(await cancel(omar, id)).toEqual({ sent: false });
    const { cancelledAt } = await row(id);
    await cancel({ ...omar, name: "Someone else" }, id);
    await publishDue({ db: prisma, now: at });
    expect(await row(id)).toMatchObject({ cancelledAt, cancelledBy: "Omar", targets: [] });
    await expect(cancel(omar, "nothing")).rejects.toMatchObject({ status: 404 });
  });

  it("takes down one that is out, also in the second it goes out", async () => {
    const { id } = await go();
    expect(await cancel(omar, id)).toEqual({ sent: true });
    expect(await gets(owner, id)).toBe(false);
    expect((await row(id)).targets.length).toBeGreaterThan(0);

    const racing = await go(tomorrow);
    const [{ sent }] = await Promise.all([cancel(omar, racing.id), publishDue({ db: prisma, now: at })]);
    expect((await row(racing.id)).targets.length > 0).toBe(sent);
    expect(await gets(owner, racing.id)).toBe(false);
  });
});

describe("in the café's console", () => {
  it("puts what went out last on top, not what was written last", async () => {
    const waiting = await go(tomorrow), first = await go(), second = await go(), ours = [waiting.id, first.id, second.id];
    const shown = async () => (await newsFor(gate(owner))).map((n) => n.id).filter((id) => ours.includes(id));
    expect(await shown()).toEqual([second.id, first.id]);
    await publishDue({ db: prisma, now: at });
    expect(await shown()).toEqual([waiting.id, second.id, first.id]);
  });

  it("keeps confirming and dismissing apart", async () => {
    const { id } = await go({ title: "New prices" });
    const does = (action, user = owner, tenant = a) => mark(gate(user, tenant), { id, action });
    const receipt = async () => (await row(id)).receipts.find((r) => r.userId === owner.id);

    await does("seen");
    expect(await receipt()).toMatchObject({ ackAt: null, dismissedAt: null });
    expect(await gets(owner, id)).toBe(true);
    await does("ack");
    const { seenAt, ackAt } = await receipt();
    expect(await gets(owner, id)).toBe(false);
    await Promise.all([does("ack"), does("seen"), does("dismiss"), does("dismiss")]);
    expect(await receipt()).toMatchObject({ seenAt, ackAt, dismissedAt: expect.any(Date) });

    await does("dismiss", cashier);
    const { people } = await row(id).then((r) => ({ people: r.reachUsers }));
    expect((await history({})).rows.find((r) => r.id === id)).toMatchObject({ state: "sent", people, seen: 2, confirmed: 1, dismissed: 2, audience: "2 chosen cafés, the whole team", cafeNames: ["Alpha Cafe", "Beta Cafe"] });
  });

  it("takes marks only from the people it was for", async () => {
    const { id } = await go(), stranger = await join(a, "cashier");
    for (const [who, tenant, action, status] of [[stranger, a, "ack", 404], [owner, b, "ack", 404], [owner, a, "toString", 400]]) {
      await expect(mark(gate(who, tenant), { id, action })).rejects.toMatchObject({ status });
    }
    expect((await row(id)).receipts).toEqual([]);
  });
});
