import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { saveBrand } from "@/modules/branding/service";
import { listBranches, outletDetail } from "@/modules/branches/queries";
import { branchState } from "@/modules/branches/rules";
import { archiveBranch, createBranch, restoreBranch, setBranchStatus, updateBranch } from "@/modules/branches/service";
import { cafeSettings, saveCafeSettings } from "@/modules/branches/settings";
import { bindDevice, publicBinding, resolveScan } from "@/modules/tables/binding";
import { addTables, clearTable, removeTable, rotateTable, updateTable } from "@/modules/tables/service";
import { makeFixtures } from "./fixtures";

const signedIn = vi.hoisted(() => ({ user: null, cafeId: null }));
vi.mock("next-auth", () => ({
  getServerSession: async () => signedIn.user && { user: { id: signedIn.user.id, role: signedIn.user.role, tenantId: signedIn.user.tenantId, epoch: 0, signedInAt: Date.now(), audience: "staff" } },
}));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/tenant", async () => {
  const { prisma } = await import("@/lib/db");
  const cafe = async () => prisma.tenant.findUnique({ where: { id: signedIn.cafeId } });
  return { getHostTenant: cafe, getCurrentTenant: cafe };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "localhost:3000" }) }));

const fx = await makeFixtures();
const { prisma, a, b, a1, a2, b1, tA, tB } = fx;
afterAll(() => prisma.$disconnect());
beforeEach(() => { signedIn.user = null; signedIn.cafeId = a.id; });

const person = (user) => ({ id: user.id, name: user.name, role: user.role });
const owner = { tenantId: a.id, branchIds: null, staff: person(fx.owner) };
const manager = { tenantId: a.id, branchIds: [a2.id], staff: { id: fx.owner.id, name: "Manager", role: "manager" } };
const refused = (status, message) => expect.objectContaining({ status, ...(message ? { message: expect.stringMatching(message) } : {}) });
const logged = (where) => prisma.activityLog.findMany({ where: { tenantId: a.id, ...where }, orderBy: { createdAt: "desc" } });
const revOf = async (id) => (await prisma.branch.findUnique({ where: { id } })).settingsRev;
const order = (data) => prisma.order.create({ data: { tenantId: a.id, userId: fx.owner.id, subtotal: 100, tax: 5, reward: 0, total: 105, totalPaise: 10500, ...data } });

const routes = import.meta.glob("../../app/api/{admin/branches,admin/settings,brand,tables}/**/route.js");
async function call(path, method, body, params = {}) {
  const route = await routes[`../../app/api/${path}/route.js`]();
  const req = new Request(`http://localhost:3000/api/${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  const res = await route[method](req, { params: Promise.resolve(params) });
  return { status: res.status, data: await res.json() };
}

describe("outlet settings", () => {
  it("refuses a save from a page that was read before somebody else's", async () => {
    const rev = await revOf(a1.id);
    const saved = await updateBranch(owner, a1.id, { rev, phone: "080 4123 4567", hands: "4", print: { paper: 58 } });
    expect(saved).toMatchObject({ rev: rev + 1, phone: "080 4123 4567", hands: 4, print: { paper: 58, autoKitchen: true, card: "medium" } });
    await expect(updateBranch(owner, a1.id, { rev, phone: "080 9999 9999" })).rejects.toMatchObject({ status: 409, extra: { code: "STALE" } });
    await expect(updateBranch(owner, a1.id, { phone: "080 9999 9999" })).rejects.toMatchObject({ status: 409 });
    expect((await prisma.branch.findUnique({ where: { id: a1.id } })).phone).toBe("080 4123 4567");
    expect((await logged({ action: "branch.update" })).map((l) => JSON.parse(l.meta))).toEqual([{ changed: ["phone", "hands", "printPrefs"] }]);
  });

  it("lets only one of two people who save at the same moment through", async () => {
    const rev = await revOf(a1.id);
    const both = await Promise.allSettled(["One street", "Two street"].map((address) => updateBranch(owner, a1.id, { rev, address })));
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("checks what comes in", async () => {
    const rev = await revOf(a1.id);
    const save = (body) => updateBranch(owner, a1.id, { rev, ...body });
    await expect(save({ name: " " })).rejects.toEqual(refused(400, /name/));
    await expect(save({ name: "alpha ANNEX" })).rejects.toEqual(refused(409, /already have an outlet/));
    await expect(save({ phone: "call us" })).rejects.toEqual(refused(400, /phone number/));
    await expect(save({ hands: 0 })).rejects.toEqual(refused(400, /1 to 20/));
    await expect(save({ handoffMins: 31 })).rejects.toEqual(refused(400, /0 to 30/));
    await expect(save({ hours: [{ open: "08:00", close: "22:00" }] })).rejects.toEqual(refused(400, /seven days/));
    await expect(save({ gstin: "27AAPFU0939F1ZX" })).rejects.toEqual(refused(400));
    expect(await revOf(a1.id)).toBe(rev);
  });

  it("ignores fields that aren't settings", async () => {
    await updateBranch(owner, a1.id, { rev: await revOf(a1.id), tenantId: b.id, archived: true, code: "ZZZ", status: "closed", dineInOn: "no" });
    expect(await prisma.branch.findUnique({ where: { id: a1.id } })).toMatchObject({ tenantId: a.id, archived: false, code: "MAIN", status: "open", dineInOn: true });
  });

  it("keeps tax details for the owner", async () => {
    await expect(updateBranch(manager, a2.id, { rev: await revOf(a2.id), gstin: "27AAPFU0939F1ZV" })).rejects.toEqual(refused(403, /owner/));
    await updateBranch(owner, a2.id, { rev: await revOf(a2.id), gstin: "27aapfu0939f1zv" });
    expect((await prisma.branch.findUnique({ where: { id: a2.id } })).gstin).toBe("27AAPFU0939F1ZV");
    expect(await logged({ action: "branch.fiscal" })).toHaveLength(1);
  });
});

describe("who may touch an outlet", () => {
  it("hides outlets a manager doesn't work at", async () => {
    await expect(outletDetail(manager, a1.id)).rejects.toEqual(refused(404));
    await expect(updateBranch(manager, a1.id, { rev: await revOf(a1.id), name: "Mine" })).rejects.toEqual(refused(404));
    await expect(setBranchStatus(manager, a1.id, { status: "closed" })).rejects.toEqual(refused(404));
    await expect(updateTable(manager, tA.id, { label: "Mine" })).rejects.toEqual(refused(404));
    expect((await listBranches(manager)).map((r) => r.id)).toEqual([a2.id]);
    expect((await outletDetail(manager, a2.id)).name).toBe("Alpha Annex");
  });

  it("hides everything of another café", async () => {
    await expect(outletDetail(owner, b1.id)).rejects.toEqual(refused(404));
    await expect(updateBranch(owner, b1.id, { rev: 0, name: "Ours" })).rejects.toEqual(refused(404));
    await expect(archiveBranch(owner, b1.id)).rejects.toEqual(refused(404));
    for (const work of [rotateTable, clearTable, removeTable]) await expect(work(owner, tB.id)).rejects.toEqual(refused(404));
    expect(await prisma.table.findUnique({ where: { id: tB.id } })).toMatchObject({ qrCode: tB.qrCode, label: "T7" });
  });

  it("keeps a cashier out, whatever the page shows", async () => {
    signedIn.user = fx.cashier;
    const at = { id: a1.id }, table = { id: tA.id };
    for (const answer of [
      await call("admin/branches", "GET"), await call("admin/branches", "POST", { name: "New" }), await call("admin/branches/[id]", "PATCH", { name: "X" }, at),
      await call("admin/branches/[id]/status", "POST", { status: "closed" }, at), await call("admin/branches/[id]/archive", "POST", undefined, at),
      await call("admin/settings", "GET"), await call("admin/settings", "PUT", { storeName: "X" }), await call("brand", "PUT", { name: "X" }),
      await call("tables", "POST", { branchId: a1.id, label: "X" }), await call("tables/[id]", "PATCH", { label: "X" }, table), await call("tables/[id]/rotate", "POST", undefined, table),
    ]) expect(answer.status).toBe(403);
    expect((await call("tables", "GET")).data.map((t) => t.label)).toEqual(["T7"]);
  });

  it("wants somebody signed in, and gives the owner the same screens", async () => {
    expect((await call("admin/settings", "GET")).status).toBe(401);
    signedIn.user = fx.owner;
    expect((await call("admin/settings", "GET")).data).toMatchObject({ dineInOn: true, cartMaxQty: 10 });
    const stale = await call("admin/settings", "PUT", { rev: 999, storeName: "X" });
    expect(stale).toMatchObject({ status: 409, data: { code: "STALE" } });
  });
});

describe("open, pause and close", () => {
  it("opens again by itself when the pause is over", async () => {
    const paused = await setBranchStatus(manager, a2.id, { status: "paused", minutes: 30 });
    expect(paused.state.accepting).toBe(false);
    const row = await prisma.branch.findUnique({ where: { id: a2.id } });
    expect(branchState(row, new Date(Date.now() + 29 * 60_000)).accepting).toBe(false);
    expect(branchState(row, new Date(Date.now() + 31 * 60_000)).accepting).toBe(true);
    expect((await setBranchStatus(manager, a2.id, { status: "open" })).state.accepting).toBe(true);
    expect((await prisma.branch.findUnique({ where: { id: a2.id } })).pausedUntil).toBe(null);
  });

  it("refuses an end that is over, too far away or no time at all", async () => {
    const until = (ms) => setBranchStatus(manager, a2.id, { status: "paused", pausedUntil: new Date(Date.now() + ms).toISOString() });
    await expect(until(-60_000)).rejects.toEqual(refused(400, /still to come/));
    await expect(until(8 * 86_400_000)).rejects.toEqual(refused(400, /7 days/));
    await expect(setBranchStatus(manager, a2.id, { status: "paused", minutes: "soon" })).rejects.toEqual(refused(400));
    await expect(setBranchStatus(manager, a2.id, { status: "on fire" })).rejects.toEqual(refused(400));
  });
});

describe("adding and archiving", () => {
  it("starts a new outlet closed, with its own name and code", async () => {
    const [one, two] = await Promise.allSettled([createBranch(owner, { name: "Koramangala" }), createBranch(owner, { name: "koramangala" })]);
    expect([one.status, two.status].sort()).toEqual(["fulfilled", "rejected"]);
    const { id } = (one.value || two.value);
    expect(await prisma.branch.findUnique({ where: { id } })).toMatchObject({ code: "KOR", status: "closed", tenantId: a.id });
    await expect(createBranch(owner, { name: "Second", code: "KOR" })).rejects.toEqual(refused(409, /short code KOR/));
    await expect(createBranch(owner, { name: "Second", code: "K" })).rejects.toEqual(refused(400, /2 to 6/));
  });

  it("waits for open orders and the till, then keeps the history", async () => {
    const { id } = await createBranch(owner, { name: "Old corner" });
    const open = [await order({ branchId: id, status: "placed" }), await order({ branchId: id, status: "ready" })];
    const shift = await prisma.tillShift.create({ data: { tenantId: a.id, branchId: id, openedById: fx.owner.id, openedByName: "Owner", openingFloat: 0 } });
    await expect(archiveBranch(owner, id)).rejects.toEqual(refused(409, /2 open orders and an open till shift/));
    await prisma.order.updateMany({ where: { id: { in: open.map((o) => o.id) } }, data: { status: "completed" } });
    await expect(archiveBranch(owner, id)).rejects.toEqual(refused(409, /till shift/));
    await prisma.tillShift.update({ where: { id: shift.id }, data: { closedAt: new Date() } });
    await archiveBranch(owner, id);
    expect((await listBranches(owner)).map((r) => r.id)).not.toContain(id);
    expect((await listBranches(owner, { archived: true })).find((r) => r.id === id)).toMatchObject({ archived: true, status: "closed" });
    expect(await prisma.order.count({ where: { branchId: id } })).toBe(2);
    await expect(setBranchStatus(owner, id, { status: "open" })).rejects.toEqual(refused(404));
    await restoreBranch(owner, id);
    expect(await prisma.branch.findUnique({ where: { id } })).toMatchObject({ archived: false, status: "closed" });
  });

  it("keeps the last outlet, also when two are archived at once", async () => {
    const gate = { tenantId: b.id, branchIds: null, staff: { id: "x", name: "Beta", role: "owner" } };
    await expect(archiveBranch(gate, b1.id)).rejects.toEqual(refused(409, /only outlet/));
    const { id } = await createBranch(gate, { name: "Second" });
    const both = await Promise.allSettled([archiveBranch(gate, b1.id), archiveBranch(gate, id)]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("counts today's sales and open orders of each outlet", async () => {
    await order({ branchId: a2.id, status: "completed", paymentStatus: "paid", paidAt: new Date() });
    await order({ branchId: a2.id, status: "preparing", paymentStatus: "pending", payment: "counter" });
    const [row] = await listBranches(manager);
    expect(row).toMatchObject({ openOrders: 1, today: { orders: 1, salesPaise: 10500, averagePaise: 10500 } });
    const detail = await outletDetail(manager, a2.id);
    expect(detail).toMatchObject({ openOrders: 1, ownPrices: 0, tables: { inService: 0, outOfService: 0 } });
    expect(detail.recent).toHaveLength(2);
  });
});

describe("café settings and branding", () => {
  it("share one revision, so nobody overwrites anybody", async () => {
    const { rev } = await cafeSettings(owner);
    const saved = await saveCafeSettings(owner, { rev, storeName: "Alpha", contactEmail: "Hello@Alpha.test", fssaiLicense: "1001 2345 6789 01", cartMaxQty: "12", qrOn: false, tenantId: b.id });
    expect(saved).toMatchObject({ rev: rev + 1, storeName: "Alpha", fssaiLicense: "10012345678901", cartMaxQty: 12, qrOn: false });
    await expect(saveBrand(owner, { rev, name: "Beta" })).rejects.toMatchObject({ status: 409, extra: { code: "STALE" } });
    const brand = await saveBrand(owner, { rev: saved.rev, name: "Alpha", brandHex: "#0B5FFF", logo: "/brand/cravely-mark.svg", theme: { hero: "photo", itemCard: "<b>" } });
    expect(brand).toMatchObject({ rev: rev + 2, brandHex: "#0b5fff", logo: "/brand/cravely-mark.svg", theme: { hero: "photo", itemCard: "row" } });
    await expect(saveCafeSettings(owner, { rev: saved.rev, storeName: "Old" })).rejects.toMatchObject({ status: 409 });
    expect((await logged({ action: "settings.update" }))).toHaveLength(1);
    expect((await logged({ action: "brand.update" }))).toHaveLength(1);
  });

  it("checks what comes in", async () => {
    const { rev } = await cafeSettings(owner);
    for (const body of [{ storeName: "" }, { contactEmail: "nobody" }, { contactPhone: "12" }, { fssaiLicense: "12" }, { cartMaxQty: 21 }, { cashierDiscountMax: 101 }, { sharePoints: 0 }]) {
      await expect(saveCafeSettings(owner, { rev, ...body })).rejects.toEqual(refused(400));
    }
    for (const body of [{ name: "" }, { brandHex: "red" }, { darkHex: "#ffffff" }, { font: "Comic Sans" }, { logo: "javascript:alert(1)" }]) {
      await expect(saveBrand(owner, { rev, ...body })).rejects.toEqual(refused(400));
    }
    expect((await cafeSettings(owner)).rev).toBe(rev);
  });

  it("lets a café keep a light colour it already had", async () => {
    await prisma.tenant.update({ where: { id: a.id }, data: { brandHex: "#ffcc00" } });
    const { rev } = await cafeSettings(owner);
    expect(await saveBrand(owner, { rev, name: "Alpha Cafe", brandHex: "#ffcc00" })).toMatchObject({ name: "Alpha Cafe", brandHex: "#ffcc00" });
  });

  it("answers the storefront without secrets", async () => {
    const { data } = await call("brand", "GET");
    expect(data).toMatchObject({ name: "Alpha Cafe", subdomain: a.slug, theme: { hero: "photo" }, locations: [], gstRate: 5 });
    expect(Object.keys(data).filter((key) => /token|secret|key|wa[A-Z]/i.test(key))).toEqual([]);
  });

  it("turns a scan into a look at the menu while table ordering is off", async () => {
    const cafe = await prisma.tenant.findUnique({ where: { id: a.id } });
    expect(await resolveScan({ tenant: { ...cafe, qrOn: true }, code: tA.qrCode })).toMatchObject({ accepting: true, browseOnly: false, reason: null });
    expect(await resolveScan({ tenant: { ...cafe, qrOn: false }, code: tA.qrCode })).toMatchObject({ accepting: false, browseOnly: true, reason: expect.stringMatching(/at the counter/) });
    // Somebody who scanned before it was switched off is told the same.
    const { binding } = await bindDevice({ tenant: cafe, code: tA.qrCode });
    expect([true, false].map((qrOn) => publicBinding(binding, { ...cafe, qrOn }).accepting)).toEqual([true, false]);
  });
});

describe("tables", () => {
  it("refuses an empty name and one that is taken", async () => {
    await expect(addTables(owner, a1.id, { label: "  " })).rejects.toEqual(refused(400, /name/));
    await expect(addTables(owner, a1.id, { label: " t7 " })).rejects.toEqual(refused(409, /already a table/));
    const [t8] = await addTables(owner, a1.id, { label: "T8", seats: 4 });
    await expect(updateTable(owner, t8.id, { label: "T7" })).rejects.toEqual(refused(409));
    await expect(updateTable(owner, t8.id, { label: "" })).rejects.toEqual(refused(400));
    await expect(updateTable(owner, t8.id, { seats: 0 })).rejects.toEqual(refused(400, /1 to 30/));
    expect(await updateTable(owner, t8.id, { label: "t8", seats: "6" })).toMatchObject({ label: "t8", seats: 6 });
    expect(await addTables(manager, a2.id, { label: "T7" })).toHaveLength(1);
  });

  it("gives one of two people the name and counts on from the free ones", async () => {
    const both = await Promise.allSettled([addTables(owner, a1.id, { label: "Window" }), addTables(owner, a1.id, { label: "window" })]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const [three, four] = await Promise.all([addTables(owner, a1.id, { count: 3 }), addTables(owner, a1.id, { count: "4" })]);
    const labels = [...three, ...four].map((t) => t.label);
    expect(new Set(labels).size).toBe(7);
    expect(labels).not.toContain("T7");
    await expect(addTables(owner, a1.id, { count: 41 })).rejects.toEqual(refused(400, /1 and 40/));
  });

  it("makes a new code, ends the sessions and writes it down together, or not at all", async () => {
    const tenant = await prisma.tenant.update({ where: { id: a.id }, data: { qrOn: true } });
    await bindDevice({ tenant, code: tA.qrCode });
    const live = () => prisma.tableBinding.count({ where: { tableId: tA.id, revokedAt: null } });
    const row = () => prisma.table.findUnique({ where: { id: tA.id } });
    const before = await row(), sessions = await live();
    expect(sessions).toBeGreaterThan(0);
    await expect(rotateTable({ ...owner, staff: { ...owner.staff, name: 5 } }, tA.id)).rejects.toThrow(); // the log entry can't be written
    expect(await row()).toEqual(before);
    expect(await live()).toBe(sessions);
    await rotateTable(owner, tA.id);
    expect(await live()).toBe(0);
    expect(await row()).toMatchObject({ qrVersion: before.qrVersion + 1, bindingEpoch: before.bindingEpoch + 1, legacyQrAllowed: false });
    await expect(resolveScan({ tenant, code: before.qrCode })).rejects.toEqual(refused(404));
    await expect(resolveScan({ tenant, tableId: tA.id })).rejects.toEqual(refused(404));
    expect((await logged({ action: "table.rotate" }))).toHaveLength(1);
  });

  it("takes a table out of service and back", async () => {
    const tenant = await prisma.tenant.findUnique({ where: { id: a.id } });
    const { qrCode } = await prisma.table.findUnique({ where: { id: tA.id } });
    await bindDevice({ tenant, code: qrCode });
    expect(await updateTable(owner, tA.id, { active: false })).toMatchObject({ active: false, status: "out_of_service" });
    expect(await prisma.tableBinding.count({ where: { tableId: tA.id, revokedAt: null } })).toBe(0);
    await expect(resolveScan({ tenant, code: qrCode })).rejects.toEqual(refused(404));
    expect(await updateTable(owner, tA.id, { active: true })).toMatchObject({ active: true, status: "open" });
    expect((await resolveScan({ tenant, code: qrCode })).table.label).toBe("T7");
  });

  it("removes only a table nobody has ordered from", async () => {
    await order({ branchId: a1.id, tableId: tA.id, tableLabel: "T7", status: "completed" });
    await expect(removeTable(owner, tA.id)).rejects.toEqual(refused(409, /out of service/));
    const [extra] = await addTables(owner, a1.id, { label: "Mistake" });
    await removeTable(owner, extra.id);
    expect(await prisma.table.count({ where: { id: extra.id } })).toBe(0);
  });
});
