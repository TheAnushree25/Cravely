import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { makeFixtures } from "./fixtures";
import { customerDetail, exportCustomers, listCustomers } from "../../modules/customers/directory";
import { adjustPoints } from "../../modules/customers/points";
import { feedbackPage, reply } from "../../modules/feedback/service";
import { loyaltySettings, saveLoyalty, saveReward } from "../../modules/loyalty/service";
import { decideShare, listShares } from "../../modules/marketing/shares";

const { prisma, a, b, a1, a2, b1, owner } = await makeFixtures();
afterAll(() => prisma.$disconnect());

const boss = { tenantId: a.id, staff: { id: owner.id, name: "Owner", role: "owner" }, branchIds: null };
const stranger = { tenantId: b.id, staff: { id: "x", name: "Other", role: "owner" }, branchIds: null };
const manager = { tenantId: a.id, staff: { id: "m", name: "Meera", role: "manager" }, branchIds: [a1.id] };

let n = 0;
const guest = (over = {}) => prisma.user.create({ data: { tenantId: a.id, name: "Asha Rao", email: `${randomUUID()}@test.app`, phone: `+9198765${10_000 + n++}`, password: "x", role: "customer", points: 100, ...over } });
const order = (userId, branchId, rupees, over = {}) => prisma.order.create({ data: { tenantId: a.id, userId, branchId, subtotal: rupees, tax: 0, reward: 0, total: rupees, totalPaise: rupees * 100, paymentStatus: "paid", status: "completed", paidAt: new Date(), ...over } });
const balance = async (id) => (await prisma.user.findUnique({ where: { id } })).points;
const ledger = (userId) => prisma.pointsEntry.findMany({ where: { userId } });
const change = (gate, id, over) => adjustPoints(gate, id, { delta: 50, reason: "Late order", seen: 100, key: randomUUID(), ...over });

describe("changing points", () => {
  it("lets one of two changes at once through, and the balance and the ledger agree", async () => {
    const g = await guest();
    const both = await Promise.allSettled([change(boss, g.id), change(boss, g.id, { delta: -30 })]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(both.find((r) => r.status === "rejected").reason).toMatchObject({ status: 409 });
    const lines = await ledger(g.id);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ reason: "Late order", actorId: owner.id });
    expect(await balance(g.id)).toBe(100 + lines[0].delta);
  });
  it("does the same request only once", async () => {
    const g = await guest(), key = randomUUID();
    expect(await Promise.all([change(boss, g.id, { key }), change(boss, g.id, { key })])).toEqual([{ points: 150 }, { points: 150 }]);
    expect(await ledger(g.id)).toHaveLength(1);
    await expect(change(boss, g.id, { key, delta: 60 })).rejects.toMatchObject({ status: 409 });
  });
  it("never goes below zero", async () => {
    const g = await guest();
    await expect(change(boss, g.id, { delta: -101 })).rejects.toMatchObject({ status: 400 });
    expect(await change(boss, g.id, { delta: -100 })).toEqual({ points: 0 });
  });
  it("is for the owner of this café, with a number and a reason", async () => {
    const g = await guest();
    await expect(change(manager, g.id)).rejects.toMatchObject({ status: 403 });
    await expect(change(stranger, g.id)).rejects.toMatchObject({ status: 404 });
    await expect(change(boss, owner.id)).rejects.toMatchObject({ status: 404 }); // staff have no points
    for (const bad of [{ delta: 0 }, { delta: 1.5 }, { delta: "lots" }, { reason: " " }]) await expect(change(boss, g.id, bad)).rejects.toMatchObject({ status: 400 });
    expect([await balance(g.id), (await ledger(g.id)).length]).toEqual([100, 0]);
  });
});

describe("shared posts", () => {
  const post = (userId) => prisma.socialPost.create({ data: { tenantId: a.id, userId, url: "https://instagram.com/p/1" } });
  it("pays for an approval once, however often it is pressed", async () => {
    const g = await guest(), p = await post(g.id), { reward } = await listShares(boss, {});
    const presses = await Promise.allSettled([1, 2, 3].map(() => decideShare(boss, { id: p.id, action: "approve" })));
    expect(presses.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await balance(g.id)).toBe(100 + reward);
    expect(await ledger(g.id)).toMatchObject([{ delta: reward, reason: "Shared post" }]);
    await expect(decideShare(boss, { id: p.id, action: "decline", reason: "Too late" })).rejects.toMatchObject({ status: 409 });
  });
  it("needs a reason to decline, moves no points, and stays inside the café", async () => {
    const g = await guest(), p = await post(g.id);
    await expect(decideShare(boss, { id: p.id, action: "decline" })).rejects.toMatchObject({ status: 400 });
    await expect(decideShare(stranger, { id: p.id, action: "approve" })).rejects.toMatchObject({ status: 404 });
    await decideShare(boss, { id: p.id, action: "decline", reason: "Not public" });
    expect([await balance(g.id), (await ledger(g.id)).length]).toEqual([100, 0]);
    expect((await listShares(boss, { status: "rejected" })).rows[0]).toMatchObject({ id: p.id, reason: "Not public", by: "Owner" });
  });
});

describe("the customer list", () => {
  it("shows a manager only their outlets and masked contacts", async () => {
    const both = await guest({ name: "Bela Both", points: 900 }), away = await guest({ name: "Bela Away" });
    const here = await order(both.id, a1.id, 200), there = await order(both.id, a2.id, 999);
    await order(both.id, a1.id, 400, { voidedAt: new Date() });
    await order(both.id, a1.id, 500, { paymentStatus: "pending" });
    await order(away.id, a2.id, 300);
    await prisma.pointsEntry.createMany({ data: [here, there].map((o) => ({ tenantId: a.id, userId: both.id, orderId: o.id, delta: 10, reason: "sale" })) });

    const all = await listCustomers(boss, { q: "bela", sort: "spend" });
    expect(all.rows.map((r) => [r.name, r.orders, r.spentPaise, r.phone])).toEqual([["Bela Both", 2, 119_900, both.phone], ["Bela Away", 1, 30_000, away.phone]]);
    const mine = await listCustomers(manager, { q: "bela" });
    expect(mine.rows).toHaveLength(1);
    expect(mine.rows[0]).toMatchObject({ orders: 1, spentPaise: 20_000, phone: `•••• ${both.phone.slice(-4)}` });
    expect(JSON.stringify(mine)).not.toContain(both.phone);

    const seen = await customerDetail(manager, both.id);
    expect(seen).toMatchObject({ orderCount: 1, spentPaise: 20_000, hidden: 1 });
    expect(seen.ledger).toHaveLength(1);
    expect(JSON.stringify(seen)).not.toContain(both.phone);
    await expect(customerDetail(manager, away.id)).rejects.toMatchObject({ status: 404 });
    await expect(customerDetail(stranger, both.id)).rejects.toMatchObject({ status: 404 });
    await expect(exportCustomers(manager, {})).rejects.toMatchObject({ status: 403 });
  });
  it("lets a manager look up a number they know, but not guess one", async () => {
    const g = await guest({ name: "Chitra" });
    await order(g.id, a1.id, 100);
    const find = async (gate, q) => (await listCustomers(gate, { q })).rows.map((r) => r.id);
    expect(await find(manager, g.phone)).toEqual([g.id]);
    expect(await find(manager, g.phone.slice(-4))).toContain(g.id);
    expect(await find(manager, g.phone.slice(3, 9))).toEqual([]);
    expect(await find(boss, "%")).toEqual([]); // a percent sign is just a sign
  });
  it("downloads what the filters show, and writes that down", async () => {
    expect(await exportCustomers(boss, { q: "bela" })).toHaveLength(2);
    expect(await prisma.activityLog.count({ where: { tenantId: a.id, action: "customer.export" } })).toBe(1);
  });
});

describe("feedback", () => {
  it("belongs to the outlet of its order and gets one answer at a time", async () => {
    const g = await guest(), here = await order(g.id, a1.id, 100), there = await order(g.id, a2.id, 100);
    const rate = (o, rating, comment, branchId) => prisma.feedback.create({ data: { tenantId: a.id, userId: g.id, orderId: o?.id, rating, comment, branchId, name: "Asha" } });
    const good = await rate(here, 5, "Lovely flat white", a1.id), bad = await rate(there, 1, "Cold food", a2.id);
    await rate(null, 4, "Nice music", a1.id);

    const mine = await feedbackPage(manager, { view: "all" });
    expect(mine).toMatchObject({ total: 2, average: 4.5 });
    expect(mine.rows.map((r) => r.id)).not.toContain(bad.id);
    expect((await feedbackPage(boss, { view: "all" })).rows).toHaveLength(3);
    expect((await feedbackPage(boss, { view: "all", rating: "1" })).rows.map((r) => r.id)).toEqual([bad.id]);
    await expect(reply(manager, bad.id, { reply: "Sorry", seen: null })).rejects.toMatchObject({ status: 404 });
    await expect(reply(stranger, good.id, { reply: "Hi", seen: null })).rejects.toMatchObject({ status: 404 });

    const both = await Promise.allSettled([reply(manager, good.id, { reply: "Thank you", seen: null }), reply(boss, good.id, { reply: "Thanks", seen: null })]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const saved = await prisma.feedback.findUnique({ where: { id: good.id } });
    expect(["Meera", "Owner"]).toContain(saved.repliedBy);
    await reply(boss, good.id, { reply: "Thank you, Asha", seen: saved.repliedAt.toISOString() });
    expect((await feedbackPage(boss, { view: "answered" })).rows).toMatchObject([{ reply: "Thank you, Asha", repliedBy: "Owner" }]);
  });
  it("keeps the other café's things out of sight", async () => {
    await prisma.feedback.create({ data: { tenantId: b.id, branchId: b1.id, rating: 3, comment: "Fine" } });
    expect((await feedbackPage(stranger, { view: "all" })).total).toBe(1);
    expect((await listCustomers(stranger, {})).rows.filter((r) => r.name.startsWith("Bela"))).toEqual([]);
  });
});

describe("loyalty settings", () => {
  const item = async (tenantId) => {
    const c = await prisma.category.create({ data: { id: randomUUID(), tenantId, label: "Coffee" } });
    return prisma.item.create({ data: { id: randomUUID(), tenantId, categoryId: c.id, name: "Cold brew", price: 200, img: "", desc: "" } });
  };
  it("only gives away items of this café, and refuses an old screen", async () => {
    const own = await item(a.id), foreign = await item(b.id), start = await loyaltySettings(boss), free = { type: "freeItem", cost: 120, rev: start.rev };
    await expect(saveReward(boss, null, { ...free, itemId: foreign.id })).rejects.toMatchObject({ status: 400 });
    const next = await saveReward(boss, null, { ...free, itemId: own.id }), made = next.rewards.find((r) => r.itemId === own.id);
    expect(made).toMatchObject({ title: "Free Cold brew", cost: 120, gone: false });
    await expect(saveLoyalty(boss, { earnRate: 5, tiers: start.tiers, rev: start.rev })).rejects.toMatchObject({ status: 409 });
    expect(await saveLoyalty(boss, { earnRate: 5, tiers: start.tiers, rev: next.rev })).toMatchObject({ earnRate: 5, rev: next.rev + 1 });
    await expect(saveReward(stranger, made.id, { ...free, itemId: foreign.id, rev: (await loyaltySettings(stranger)).rev })).rejects.toMatchObject({ status: 404 });
  });
});
