import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { makeFixtures } from "./fixtures";
import { salesSummary } from "../../modules/reporting/metrics";
import { analytics, compareOutlets, itemsSheet, overview, salesSheet } from "../../modules/reporting/reports";
import { dayRange } from "../../modules/shared/time";

// React has cache() only on a server.
vi.mock("react", async (load) => ({ ...(await load()), cache: (work) => work }));

const fx = await makeFixtures();
const { prisma, a, b, a1, a2, b1, tA, owner, cashier } = fx;
afterAll(() => prisma.$disconnect());

const guest = (tenantId, name) => prisma.user.create({ data: { tenantId, name, email: `${randomUUID()}@test.app`, password: "x", role: "customer", guest: true } });
const asha = await guest(a.id, "Asha");
const other = await guest(b.id, "Other");

// One bill. `at` is when it was paid, as an India wall clock: "2026-03-10 23:59".
const ist = (s) => new Date(`${s.replace(" ", "T")}:00+05:30`);
const sale = ({ at, rupees = 100, branchId = a1.id, tenantId = a.id, userId = asha.id, ...rest }) => prisma.order.create({
  data: { tenantId, branchId, userId, subtotal: rupees, tax: 0, reward: 0, total: rupees, paymentStatus: "paid", status: "completed", createdAt: ist(at), paidAt: ist(at), ...rest },
});

const category = await prisma.category.create({ data: { id: randomUUID(), tenantId: a.id, label: "Drinks" } });
const item = (name) => prisma.item.create({ data: { id: randomUUID(), tenantId: a.id, categoryId: category.id, name, price: 100, img: "", desc: "" } });

const everywhere = { tenantId: a.id, staff: { id: owner.id, name: "Owner", role: "owner" }, branchIds: null };
const atMain = { tenantId: a.id, staff: { id: "m", name: "Meera", role: "manager" }, branchIds: [a1.id] };
const own = (first, last = first) => ({ range: "own", first, last });
const later = ist("2026-12-01 12:00");
const sum = (rows, pick) => rows.reduce((s, r) => s + pick(r), 0);

// Every test has days of its own, so the bills of one never count in another.
describe("what counts as a sale", () => {
  it("splits days at midnight in India and leaves out voids, cancelled and unpaid bills", async () => {
    await sale({ at: "2026-03-10 00:00", rupees: 100, totalPaise: 10_050 });
    await sale({ at: "2026-03-10 23:59", rupees: 200 });
    await sale({ at: "2026-03-11 00:00", rupees: 999 });
    await sale({ at: "2026-03-10 12:00", rupees: 400, voidedAt: ist("2026-03-10 12:30") });
    await sale({ at: "2026-03-10 12:00", rupees: 500, status: "cancelled" });
    await sale({ at: "2026-03-10 12:00", rupees: 600, paymentStatus: "pending", paidAt: null });
    await sale({ at: "2026-03-10 12:00", rupees: 700, tenantId: b.id, branchId: b1.id, userId: other.id });
    await sale({ at: "2026-03-10 13:00", rupees: 50, branchId: a2.id });
    await sale({ at: "2026-03-10 14:00", rupees: 30, branchId: null });

    const day = { tenantId: a.id, ...dayRange("2026-03-10") };
    expect(await salesSummary(day)).toEqual({ orders: 4, salesPaise: 10_050 + 20_000 + 5_000 + 3_000, averagePaise: 9_513 });
    expect(await salesSummary({ ...day, branchIds: [a1.id] })).toEqual({ orders: 2, salesPaise: 30_050, averagePaise: 15_025 });
    expect(await salesSummary({ ...day, branchIds: [] })).toEqual({ orders: 0, salesPaise: 0, averagePaise: null });
    expect(await salesSummary({ ...day, branchIds: [b1.id] })).toEqual({ orders: 0, salesPaise: 0, averagePaise: null });
  });
});

describe("one day on every screen", () => {
  const day = "2026-04-08";
  it("adds up to the same numbers, with sales that have no outlet in a row of their own", async () => {
    await sale({ at: `${day} 00:30`, rupees: 120 });
    await sale({ at: `${day} 18:00`, rupees: 300, branchId: a2.id });
    await sale({ at: `${day} 19:00`, rupees: 80, branchId: null });
    await sale({ at: `${day} 19:00`, rupees: 5000, voidedAt: later });
    await sale({ at: "2026-04-07 12:00", rupees: 100 });
    await sale({ at: "2026-04-01 12:00", rupees: 250 });

    const home = await overview(everywhere, { day }, later), report = await analytics(everywhere, own(day), later), outlets = await compareOutlets(everywhere, own(day), later);
    const expected = { orders: 3, salesPaise: 50_000, averagePaise: 16_667 };
    expect(home.sales).toEqual(expected);
    expect(report.sales).toEqual(expected);
    expect(outlets.total).toEqual({ ...expected, change: 400 });
    expect(home.before.salesPaise).toBe(25_000); // the same weekday a week earlier
    expect([sum(outlets.rows, (r) => r.orders), sum(outlets.rows, (r) => r.salesPaise)]).toEqual([3, 50_000]);
    expect(outlets.rows.map((r) => [r.name, r.salesPaise, r.share, r.change])).toEqual([["Alpha Main", 12_000, 24, 20], ["Alpha Annex", 30_000, 60, null], ["No outlet", 8_000, 16, null]]);
    expect(sum(home.hours, (h) => h.salesPaise)).toBe(50_000);
    expect(home.hours[0]).toEqual({ label: "12 am", salesPaise: 12_000, orders: 1 }); // half past midnight is still shown
    expect(sum(report.over.now, (v) => v)).toBe(50_000);
    expect(home.live).toBe(null); // what is open right now has nothing to do with a past day
  });
  it("keeps someone who is tied to an outlet inside it", async () => {
    expect((await overview(atMain, { day }, later)).sales).toEqual({ orders: 1, salesPaise: 12_000, averagePaise: 12_000 });
    expect((await analytics(atMain, own(day), later)).sales.salesPaise).toBe(12_000);
    expect((await overview({ ...atMain, branchIds: [] }, { day }, later)).sales.orders).toBe(0);
    for (const branchId of [a2.id, b1.id, "nowhere"]) await expect(overview(atMain, { day, branchId }, later)).rejects.toMatchObject({ status: 404 });
    await expect(analytics(everywhere, { ...own(day), branchId: b1.id }, later)).rejects.toMatchObject({ status: 404 });
  });
});

describe("compared with before", () => {
  it("uses the same part of the same weekday, and says nothing when there is no past", async () => {
    const now = ist("2026-05-11 12:00");
    await sale({ at: "2026-05-04 10:00", rupees: 100 });
    await sale({ at: "2026-05-04 18:00", rupees: 900 });
    await sale({ at: "2026-05-10 10:00", rupees: 700 });
    await sale({ at: "2026-05-11 09:00", rupees: 150 });
    const today = await overview(everywhere, {}, now);
    expect([today.today, today.sales.salesPaise, today.before.salesPaise]).toEqual([true, 15_000, 10_000]);
    expect(today.hours.find((h) => h.label === "10 am").salesPaise).toBe(0);
    expect(today.hours.find((h) => h.label === "1 pm").salesPaise).toBe(null);
    const first = await analytics(everywhere, own("2026-03-08", "2026-03-10"), later);
    expect([first.before.orders, first.over.before, first.over.now]).toEqual([0, null, [null, null, 38_050]]); // the very first sale was on the 10th
  });
});

describe("guests, channels and hours", () => {
  it("counts who came back, and never the cashier behind a walk-in", async () => {
    const [ravi, zoya] = [await guest(a.id, "Ravi"), await guest(a.id, "Zoya")];
    await sale({ at: "2026-06-01 10:00", userId: ravi.id });
    await sale({ at: "2026-06-09 10:00", userId: ravi.id, branchId: a2.id });
    await sale({ at: "2026-06-09 11:00", userId: zoya.id, tableId: tA.id, tableLabel: "T7", fulfilment: "dinein", payment: "online" });
    await sale({ at: "2026-06-09 12:00", userId: cashier.id, source: "pos", tableId: tA.id, fulfilment: "dinein", paymentMethod: "cash" });
    await sale({ at: "2026-06-09 13:00", userId: cashier.id, source: "pos", paymentMethod: "upi", rupees: 250 });
    const r = await analytics(everywhere, own("2026-06-09"), later);
    expect(r.returned).toEqual({ guests: 2, percent: 50 });
    expect(r.channels.map((c) => [c.id, c.orders])).toEqual([["table", 1], ["pickup", 1], ["till", 2]]); // a till bill at a table is a till bill
    expect(Object.fromEntries(r.methods.map((m) => [m.id, m.salesPaise]))).toMatchObject({ cash: 10_000, upi: 25_000 });
    expect(sum(r.methods, (m) => m.orders)).toBe(r.sales.orders);
    const { rows } = await compareOutlets(everywhere, own("2026-06-09"), later);
    expect(rows.map((x) => [x.name, x.returned])).toEqual([["Alpha Main", 0], ["Alpha Annex", 0]]); // Ravi was new to the Annex
  });
  it("puts hours on India's clock and shows seated guests only where they were recorded", async () => {
    await sale({ at: "2026-07-06 00:30" }); // Monday in India, still Sunday in UTC
    await prisma.visit.create({ data: { tenantId: a.id, branchId: a1.id, token: randomUUID(), party: 3, seatedAt: ist("2026-07-06 13:00") } });
    const week = own("2026-07-01", "2026-07-07"), { busy } = await analytics(everywhere, week, later);
    expect([busy.rows[0], busy.cols[0], busy.values[0][0], sum(busy.values.flat(), (v) => v)]).toEqual(["Mon", "12 am", 1, 1]);
    expect((await analytics(everywhere, own("2026-07-06"), later)).busy).toBe(null);
    expect((await compareOutlets(everywhere, week, later)).rows.map((r) => r.people)).toEqual([3, null]);
  });
});

describe("what was sold", () => {
  it("ranks items, names what nobody ordered, and puts the same numbers in the download", async () => {
    const [chai, mocha] = [await item("Chai"), await item("Mocha")];
    await item("Plain water");
    const line = (i, qty, unitPaise) => ({ itemId: i.id, name: i.name, unit: 100, qty, unitPaise });
    await sale({ at: "2026-08-03 10:00", rupees: 350, items: { create: [line(chai, 3, 5_050), line(mocha, 2, null)] } });
    await sale({ at: "2026-08-05 10:00", rupees: 100, branchId: a2.id, items: { create: [line(mocha, 4, null)] } });
    const days = own("2026-08-03", "2026-08-05"), r = await analytics(everywhere, days, later);
    expect(r.best.map((i) => [i.name, i.qty, i.salesPaise])).toEqual([["Mocha", 6, 60_000], ["Chai", 3, 15_150]]);
    expect(r.least.map((i) => [i.name, i.qty])).toEqual([["Plain water", 0]]);
    expect((await compareOutlets(everywhere, days, later)).rows[1].best).toEqual([{ id: mocha.id, name: "Mocha", img: "", qty: 4, salesPaise: 40_000 }]);

    const sheet = await salesSheet(everywhere, days, later);
    expect(sheet.name).toBe("sales-2026-08-03-to-2026-08-05.csv");
    expect(sheet.rows.map((d) => [d.day, d.orders, d.salesPaise])).toEqual([["2026-08-03", 1, 35_000], ["2026-08-04", 0, 0], ["2026-08-05", 1, 10_000]]);
    expect((await itemsSheet(atMain, days, later)).rows.map((i) => [i.name, i.qty])).toEqual([["Chai", 3], ["Mocha", 2]]);
  });
});

describe("what needs someone today", () => {
  it("counts only what is waiting, and only at the person's outlets", async () => {
    const now = ist("2026-09-01 15:00"), waiting = { paymentStatus: "pending", paidAt: null, payment: "counter", status: "placed" };
    const order = (at, rest) => prisma.order.create({ data: { tenantId: a.id, branchId: a1.id, userId: asha.id, subtotal: 1, tax: 0, reward: 0, total: 1, createdAt: ist(`2026-09-01 ${at}`), ...waiting, ...rest } });
    await order("14:20", { tableId: tA.id });
    await order("14:45");
    await order("14:00", { branchId: a2.id });
    await order("14:00", { tenantId: b.id, branchId: b1.id, userId: other.id });
    await order("11:00", { status: "cancelled", refundState: "due" });
    await order("11:00", { status: "cancelled", refundState: "done" });
    const twice = await order("10:00", { status: "completed", paymentStatus: "paid", paidAt: ist("2026-09-01 10:00") });
    await prisma.paymentAttempt.create({ data: { orderId: twice.id, tenantId: a.id, amountPaise: 100, status: "refund_due" } });
    const state = async (name, rest) => prisma.branchItem.create({ data: { branchId: a1.id, itemId: (await item(name)).id, available: false, ...rest } });
    await state("Scone");
    await state("Not sold here", { listed: false });
    await state("Back since noon", { backAt: ist("2026-09-01 12:00") });
    await state("On sale again", { available: true, backAt: ist("2026-09-01 18:00") });
    const feedback = (rest) => prisma.feedback.create({ data: { tenantId: a.id, branchId: a1.id, rating: 3, ...rest } });
    await feedback({ comment: "Too sweet" });
    await feedback({ comment: "Lovely", repliedAt: now });
    await feedback({ comment: null });

    const main = (await overview(atMain, {}, now)).live;
    expect(main).toEqual({ orders: 2, tables: { busy: 1, all: 1 }, todo: { unpaid: 1, refunds: 2, feedback: 1, soldOut: { count: 1, names: ["Scone"] } } });
    const all = (await overview(everywhere, {}, now)).live;
    expect([all.orders, all.todo.unpaid]).toEqual([3, 2]);
  });
});
