import { afterAll, describe, expect, it, vi } from "vitest";
import { makeFixtures } from "./fixtures";
import { activitySheet, listActivity } from "../../modules/activity/history";
import { logActivity } from "../../modules/activity/service";

// React has cache() only on a server.
vi.mock("react", async (load) => ({ ...(await load()), cache: (work) => work }));

const { prisma, a, b, a1, a2, b1, owner, cashier } = await makeFixtures();
afterAll(() => prisma.$disconnect());

const gate = (staff, branchIds = null, tenantId = a.id) => ({ tenantId, staff, branchIds });
const boss = gate({ id: owner.id, name: "Owner", role: "owner" });
const meera = gate({ id: "meera", name: "Meera", role: "manager" }, [a1.id]);
const till = gate({ id: cashier.id, name: "Cashier", role: "cashier" }, [a2.id]);
const targets = (r) => r.rows.map((x) => x.target).sort();

await logActivity({ gate: meera, branchId: a1.id, action: "pos.void", target: "MAIN-1", meta: { reason: "Guest 98765 43210 left" } });
await logActivity({ gate: till, branchId: a2.id, action: "menu.availability", target: "Chai", meta: { available: false } });
await logActivity({ gate: boss, action: "customer.points", target: "asha@example.com", meta: { delta: 50, reason: "Goodwill" } });
await logActivity({ gate: gate({ id: "x", name: "Beta", role: "owner" }, null, b.id), branchId: b1.id, action: "pos.void", target: "BETA-1" });

describe("who sees what in the log", () => {
  it("shows an owner the whole café, in words and without contact details", async () => {
    const all = await listActivity(boss, {});
    expect(targets(all)).toEqual(["Chai", "MAIN-1", "a•••@example.com"]);
    expect(all.rows.find((r) => r.target === "MAIN-1")).toMatchObject({ what: "Voided a bill", details: "Guest number ending 3210 left", who: "Meera", role: "Manager", outlet: "Alpha Main" });
    expect(all.rows.find((r) => r.what === "Adjusted points")).toMatchObject({ details: "+50 points, Goodwill", outlet: "" });
    expect(JSON.stringify(all)).not.toMatch(/98765|asha@|delta/);
    expect([all.people.map((p) => p.name), all.actions.length, all.next]).toEqual([["Cashier", "Meera", "Owner"], 3, null]);
  });
  it("keeps a manager to their outlets: no café-wide entries, other outlets or people", async () => {
    const mine = await listActivity(meera, {});
    expect([targets(mine), mine.people.map((p) => p.name), mine.actions.map((x) => x.id)]).toEqual([["MAIN-1"], ["Meera"], ["pos.void"]]);
    for (const branchId of [a2.id, b1.id]) expect((await listActivity(meera, { branchId })).rows).toEqual([]);
    expect((await listActivity(meera, { actorId: owner.id })).rows).toEqual([]);
    expect((await listActivity({ ...meera, branchIds: [] }, {})).rows).toEqual([]);
  });
  it("filters by person, action, outlet and day", async () => {
    expect(targets(await listActivity(boss, { actorId: cashier.id }))).toEqual(["Chai"]);
    expect(targets(await listActivity(boss, { action: "pos.void" }))).toEqual(["MAIN-1"]);
    expect(targets(await listActivity(boss, { branchId: a2.id }))).toEqual(["Chai"]);
    const entry = (target, at) => prisma.activityLog.create({
      data: { tenantId: a.id, branchId: a1.id, actorName: "System", actorRole: "system", action: "floor.clear", target, createdAt: new Date(`${at}:00+05:30`) },
    });
    await entry("late", "2026-02-01T23:59");
    await entry("early", "2026-02-02T00:00");
    expect(targets(await listActivity(boss, { date: "2026-02-01" }))).toEqual(["late"]);
    expect(targets(await listActivity(boss, { date: "2026-02-02" }))).toEqual(["early"]);
  });
});

describe("a long log", () => {
  it("comes in pages of 40 without gaps or repeats, and as a file for owners only", async () => {
    const createdAt = new Date("2026-01-15T06:00:00Z"); // all at the same moment
    await prisma.activityLog.createMany({
      data: Array.from({ length: 95 }, (_, i) => ({ tenantId: a.id, branchId: a1.id, actorName: "System", actorRole: "system", action: "table.print", target: `n${i}`, createdAt })),
    });
    const pages = [];
    let cursor;
    do {
      const page = await listActivity(boss, { action: "table.print", cursor });
      pages.push(page.rows.map((r) => r.target));
      cursor = page.next;
    } while (cursor);
    expect(pages.map((p) => p.length)).toEqual([40, 40, 15]);
    expect(new Set(pages.flat()).size).toBe(95);

    const sheet = await activitySheet(boss, { action: "table.print", date: "2026-01-15" });
    expect([sheet.name, sheet.rows.length, sheet.rows[0].at]).toEqual(["activity-2026-01-15.csv", 95, "2026-01-15 11:30"]);
    await expect(activitySheet(meera, {})).rejects.toMatchObject({ status: 403 });
  });
});
