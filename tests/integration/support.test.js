import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { makeFixtures } from "./fixtures";
import * as support from "../../modules/platform/support";

const { prisma, a, b, owner } = await makeFixtures();
afterAll(() => prisma.$disconnect());

const HOUR = 3_600_000, key = () => randomUUID();
const A = { tenantId: a.id, staff: { id: owner.id, name: "Priya", role: "owner" }, branchIds: null };
const B = { tenantId: b.id, staff: { id: "someone-at-b", name: "Binu", role: "owner" }, branchIds: null };
const colleague = async (name, role = "support") => {
  const { id, email } = await prisma.user.create({ data: { name, email: `${randomUUID()}@cravely.test`, password: "x", role: "superadmin", platformRole: role } });
  return { id, name, email, role };
};
const asha = await colleague("Asha"), ravi = await colleague("Ravi"), finance = await colleague("Farah", "finance");

const ask = (extra) => support.cafeOpen(A, { about: "till", priority: "high", subject: "The till is stuck", body: "It says offline.", key: key(), ...extra });
const ticket = (id) => prisma.ticket.findUnique({ where: { id }, include: { messages: true } });
const says = (body, version, extra) => ({ body, version, key: key(), ...extra });
const cafeVersion = async (id) => (await support.cafeConversation(A, id)).version;

describe("the café's side", () => {
  it("never shows another café's conversation", async () => {
    const { id } = await ask();
    for (const work of [() => support.cafeConversation(B, id), () => support.cafeAnswer(B, id, says("Hello", 1)), () => support.cafeChange(B, id, { status: "closed", version: 1 })]) {
      await expect(work()).rejects.toMatchObject({ status: 404 });
    }
    expect((await support.cafeList(B, {})).total).toBe(0);
    expect((await support.cafeList(A, {})).rows.map((r) => r.id)).toContain(id);
    expect(await ticket(id)).toMatchObject({ status: "open", version: 1 });
  });

  it("never gets an internal note, and isn't held up by one", async () => {
    const { id } = await ask();
    const before = await support.cafeConversation(A, id);
    await support.answer(asha, id, says("SECRET they owe us money", 1, { internal: true }));
    await support.change(asha, id, { priority: "urgent", version: 2 });
    const after = await support.cafeConversation(A, id);
    expect(after).toEqual(before);
    expect(JSON.stringify([after, (await support.cafeList(A, {})).rows])).not.toMatch(/SECRET|Asha|priority/i);
    await support.cafeAnswer(A, id, says("Any news?", before.version));

    await support.answer(asha, id, says("We are on it", 4));
    const { messages, status } = await support.cafeConversation(A, id);
    expect(status).toBe("awaiting_cafe");
    expect(messages.at(-1)).toMatchObject({ author: "Cravely support", body: "We are on it" });
  });

  it("has to read what is new before answering or closing", async () => {
    const { id } = await ask();
    await support.answer(asha, id, says("Please restart it", 1));
    await expect(support.cafeAnswer(A, id, says("Hello?", 1))).rejects.toMatchObject({ status: 409 });
    await expect(support.cafeChange(A, id, { status: "closed", version: 1 })).rejects.toMatchObject({ status: 409 });
    await support.cafeChange(A, id, { status: "closed", version: 2 });
    expect((await ticket(id)).closedAt).toBeInstanceOf(Date);
    await expect(support.cafeChange(A, id, { status: "closed", version: 3 })).rejects.toMatchObject({ status: 409 });
    await support.cafeChange(A, id, { status: "open", version: 3 });
    expect(await ticket(id)).toMatchObject({ status: "open", closedAt: null });
  });
});

describe("one message, one time", () => {
  it("keeps what is sent twice only once", async () => {
    const again = { key: key() }, [first, second] = await Promise.all([ask(again), ask(again)]);
    expect(second).toEqual(first);
    const reply = says("Please hurry", 1);
    await Promise.all([support.cafeAnswer(A, first.id, reply), support.cafeAnswer(A, first.id, reply)]);
    const ours = says("On the way", 2);
    expect(await support.answer(asha, first.id, ours)).toEqual(await support.answer(asha, first.id, ours));
    expect((await ticket(first.id)).messages.map((m) => m.body).sort()).toEqual(["It says offline.", "On the way", "Please hurry"]);
  });

  it("lets only one of two colleagues answer the same state of things", async () => {
    const { id } = await ask();
    const tries = await Promise.allSettled([asha, ravi].map((p) => support.answer(p, id, says(`From ${p.name}`, 1))));
    expect(tries.map((t) => t.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(tries.find((t) => t.reason).reason).toMatchObject({ status: 409 });
    expect(await ticket(id)).toMatchObject({ version: 2, messages: { length: 2 } });
  });
});

describe("closed conversations", () => {
  it("open again with any reply, and a café's reply starts the clock again", async () => {
    const { id } = await ask();
    await support.change(asha, id, { status: "closed", version: 1 });
    expect((await ticket(id)).closedAt).toBeInstanceOf(Date);
    await prisma.ticket.update({ where: { id }, data: { dueAt: new Date(Date.now() - 5 * HOUR) } });
    await support.cafeAnswer(A, id, says("Still stuck", await cafeVersion(id)));
    const open = await ticket(id);
    expect(open).toMatchObject({ status: "open", closedAt: null });
    expect((open.dueAt - Date.now()) / HOUR).toBeCloseTo(8, 1);

    await support.change(asha, id, { status: "closed", version: open.version });
    await support.answer(asha, id, says("One more thing", open.version + 1));
    expect(await ticket(id)).toMatchObject({ status: "awaiting_cafe", closedAt: null });
  });
});

describe("our side", () => {
  it("refuses what makes no sense and leaves everything as it was", async () => {
    const { id } = await ask();
    for (const [status, work] of [
      [400, () => support.answer(asha, id, says("   ", 1))],
      [400, () => support.answer(asha, id, says("No version", undefined))],
      [400, () => support.answer(asha, id, { body: "No key", version: 1 })],
      [400, () => support.change(asha, id, { status: "solved", version: 1 })],
      [400, () => support.change(asha, id, { priority: "asap", version: 1 })],
      [400, () => support.change(asha, id, { assigneeId: finance.id, version: 1 })],
      [400, () => support.change(asha, id, { assigneeId: owner.id, version: 1 })],
      [400, () => support.change(asha, id, { version: 1 })],
      [409, () => support.change(asha, id, { status: "open", version: 1 })],
      [409, () => support.change(asha, id, { priority: "low", version: 7 })],
      [404, () => support.change(asha, "nothing", { priority: "low", version: 1 })],
      [404, () => support.openForCafe(asha, { tenantId: "nobody", about: "plan", priority: "low", subject: "x", body: "y", key: key() })],
      [400, () => ask({ about: "weather" })],
      [400, () => ask({ priority: "constructor" })],
      [400, () => ask({ subject: " " })],
    ]) await expect(work(), String(work)).rejects.toMatchObject({ status });
    expect(await ticket(id)).toMatchObject({ status: "open", version: 1, assigneeId: null, messages: { length: 1 } });
  });

  it("sorts the queue by whose turn it is", async () => {
    const { id } = await support.openForCafe(asha, { tenantId: b.id, about: "plan", priority: "urgent", subject: "Your invoice", body: "Hello", key: key() });
    const look = (q, person = asha) => support.queue(person, { cafe: b.id, ...q });
    expect((await look()).counts).toEqual({ open: 1, mine: 1, waiting: 0, risk: 0, closed: 0 });
    expect((await look({}, ravi)).counts.mine).toBe(0);
    await prisma.ticket.update({ where: { id }, data: { dueAt: new Date(Date.now() - HOUR) } });
    expect((await look({ tab: "risk" })).rows.map((r) => r.id)).toEqual([id]);
    await support.answer(asha, id, says("And?", 1));
    expect((await look()).counts).toMatchObject({ waiting: 1, risk: 0 }); // their turn now, so it can't be late
    expect((await look({ q: "invoice", priority: "urgent", owner: asha.id })).total).toBe(1);
    expect((await look({ q: "Beta" })).rows[0]).toMatchObject({ subject: "Plan: Your invoice", last: "And?", tenant: { name: "Beta Cafe" } });
    expect((await look({ owner: "none" })).total).toBe(0);
    expect((await look({ page: "99" })).page).toBe(1);
  });

  it("writes down who did what, without the words", async () => {
    const { id, no } = await ask();
    await support.change(asha, id, { assigneeId: ravi.id, version: 1 });
    await support.change(asha, id, { priority: "low", version: 2 });
    await support.answer(ravi, id, says("SECRET note", 3, { internal: true }));
    await support.answer(ravi, id, says("SECRET reply", 4));
    await support.change(ravi, id, { status: "closed", version: 5 });
    const log = await prisma.auditLog.findMany({ where: { target: { startsWith: `#${no} ` } }, orderBy: { createdAt: "asc" } });
    expect(log.map((l) => l.action)).toEqual(["support.assign", "support.priority", "support.note", "support.reply", "support.close"]);
    expect(log.every((l) => l.tenantId === a.id)).toBe(true);
    expect(log.at(-1)).toMatchObject({ actorId: ravi.id, actorEmail: ravi.email });
    expect(JSON.stringify(log)).not.toContain("SECRET");
    expect(await prisma.activityLog.findFirst({ where: { tenantId: a.id, target: { startsWith: `#${no} ` } } })).toMatchObject({ action: "support.open", actorName: "Priya" });
  });
});
