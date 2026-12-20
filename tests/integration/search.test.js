import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { makeFixtures } from "./fixtures";
import { searchCafe } from "../../modules/search/cafe";

const { prisma, a, b, a1, a2, b1, owner, cashier } = await makeFixtures();
afterAll(() => prisma.$disconnect());

const boss = { tenantId: a.id, staff: { id: owner.id, role: "owner" }, branchIds: null };
const atMain = (role, id = "m") => ({ tenantId: a.id, staff: { id, role }, branchIds: [a1.id] });
const find = async (gate, q, id) => (await searchCafe(gate, q)).groups.find((g) => g.id === id)?.items.map((i) => i.title);

const guest = (tenantId, name, digits) => prisma.user.create({
  data: { tenantId, name, phone: `+91${digits}`, email: `p91${digits}@phone.shoku`, password: "", role: "customer", guest: true },
});
const order = (tenantId, branchId, userId, orderNo, rest) => prisma.order.create({ data: { tenantId, branchId, userId, orderNo, subtotal: 1, tax: 0, reward: 0, total: 1, ...rest } });
const asha = await guest(a.id, "Asha", "9876543210"), zoya = await guest(a.id, "Zoya", "9123456780"), stranger = await guest(b.id, "Asha", "9876543210");
await order(a.id, a1.id, asha.id, "MAIN-0042", { createdAt: new Date("2026-01-01") });
for (let i = 1; i <= 8; i++) await order(a.id, a1.id, asha.id, `MAIN-${i}42`);
await order(a.id, a2.id, zoya.id, "ANX-0007", { tableLabel: "T_1" });
await order(b.id, b1.id, stranger.id, "BETA-0042");
const category = await prisma.category.create({ data: { id: randomUUID(), tenantId: a.id, label: "Drinks" } });
for (const name of ["50% Dark", "500 Dark", "Iced Latte", "Latte", "Latte Macchiato"]) {
  await prisma.item.create({ data: { id: randomUUID(), tenantId: a.id, categoryId: category.id, name, price: 100, img: "", desc: "" } });
}

describe("searching a café", () => {
  it("takes punctuation literally", async () => {
    expect(await find(boss, "50%", "menu")).toEqual(["50% Dark"]);
    expect(await find(boss, "%%", "menu")).toEqual([]);
    expect(await find(boss, "T_1", "orders")).toEqual(["Order ANX-0007"]);
    expect(await find(boss, "__", "orders")).toEqual([]);
    expect(await find(boss, "\\\\", "menu")).toEqual([]);
  });
  it("puts the best match first, even when newer ones also fit", async () => {
    expect(await find(boss, "latte", "menu")).toEqual(["Latte", "Latte Macchiato", "Iced Latte"]);
    const orders = await find(boss, "42", "orders");
    expect([orders[0], orders.length]).toEqual(["Order MAIN-0042", 6]);
    expect(await find(boss, "main-0042", "orders")).toEqual(["Order MAIN-0042"]);
  });
  it("stays inside the café and the person's outlets", async () => {
    expect(await find(boss, "BETA", "orders")).toEqual([]);
    expect(await find(atMain("cashier", cashier.id), "ANX-0007", "orders")).toEqual([]);
    expect(await find(atMain("manager"), "zoya", "customers")).toEqual([]);
    expect(await find(atMain("manager"), "asha", "customers")).toEqual(["Asha"]);
    expect(await find(boss, "asha", "customers")).toEqual(["Asha"]);
    expect(await find(atMain("manager"), "owner", "team")).toEqual([]);
    expect(await find(atMain("manager"), "cashier", "team")).toEqual(["Cashier"]);
    expect(await find(atMain("cashier", cashier.id), "asha", "customers")).toBe(undefined);
  });
  it("finds a guest by number however it is typed, but not by the address nobody gave", async () => {
    for (const q of ["9876543210", "98765 43210", "+91 98765-43210", "098765 43210"]) expect(await find(boss, q, "customers")).toEqual(["Asha"]);
    expect((await find(boss, "98765 43210", "orders")).length).toBe(6);
    expect(await find(boss, "phone.shoku", "customers")).toEqual([]);
  });
});
