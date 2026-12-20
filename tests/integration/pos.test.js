import { afterAll, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { makeFixtures } from "./fixtures";
import { charge } from "@/modules/pos/charge";
import { closeDay, dayState } from "@/modules/pos/dayEnd";
import { closeTill, moveCash, openTill } from "@/modules/pos/shifts";
import { voidBill } from "@/modules/pos/void";
import { todayIst } from "@/modules/shared/time";

const { prisma, a, b1, a1, owner, cashier } = await makeFixtures();
afterAll(() => prisma.$disconnect());
const tenantId = a.id, branchId = a1.id, teaId = `${a.id}-tea`, mugId = `${a.id}-mug`;
await prisma.category.create({ data: { id: `${a.id}-c`, label: "Drinks", tenantId } });
await prisma.item.create({ data: { id: teaId, categoryId: `${a.id}-c`, name: "Tea", price: 100, img: "", desc: "", tenantId } });
await prisma.item.create({ data: { id: mugId, categoryId: `${a.id}-c`, name: "Mug", price: 300, img: "", desc: "", tenantId, type: "merch", stockQty: 1 } });
await prisma.user.update({ where: { id: owner.id }, data: { approvalPin: await bcrypt.hash("482915", 4) } }).catch(() => null);

const tenant = await prisma.tenant.update({ where: { id: tenantId }, data: { posEnabled: true, gstRate: 5, cashierDiscountMax: 10, loyaltyEarnRate: 10 } });
const boss = { tenantId, branchIds: null, staff: owner }, till = { tenantId, branchIds: [branchId], staff: cashier };
const tea = (qty = 1) => [{ id: teaId, qty, size: "", milk: "" }];
const sell = (over = {}, key = crypto.randomUUID(), gate = till) => charge({ gate, tenant, branch: a1, key, body: { lines: tea(), paymentMethod: "cash", total: 105, ...over } });

it("needs an open shift, and only one can be open", async () => {
  await expect(sell()).rejects.toMatchObject({ status: 409, extra: { code: "SHIFT_CLOSED" } });
  const tries = await Promise.allSettled([1, 2, 3].map(() => openTill({ gate: till, branchId, openingFloat: 1000 })));
  expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(1);
});

it("charges once for a repeated tap and numbers every bill once", async () => {
  const key = crypto.randomUUID();
  const [x, y] = await Promise.all([sell({}, key), sell({}, key)]);
  expect(x.id).toBe(y.id);
  const more = await Promise.all([sell(), sell({ paymentMethod: "upi" })]);
  expect(new Set([x, ...more].map((s) => s.invoiceNo)).size).toBe(3);
  await expect(sell({ total: 200 }, key)).rejects.toMatchObject({ status: 409 });
});

it("refuses an old price, an unknown payment and the last mug twice", async () => {
  await expect(sell({ total: 90 })).rejects.toMatchObject({ extra: { code: "REVIEW" } });
  await expect(sell({ paymentMethod: "shells" })).rejects.toMatchObject({ status: 400 });
  const mug = { lines: [{ id: mugId, qty: 1 }], total: 315 };
  const tries = await Promise.allSettled([sell(mug), sell(mug)]);
  expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(1);
});

it("asks a manager for a big discount, never the cashier themself", async () => {
  const big = { discountPct: 50, total: 53 };
  await expect(sell(big)).rejects.toMatchObject({ status: 403 });
  await expect(sell({ ...big, approverId: cashier.id, pin: "482915" })).rejects.toMatchObject({ status: 403 });
});

it("voids once, gives the cash back on paper and keeps the bill", async () => {
  const sale = await sell();
  await expect(voidBill({ gate: till, orderId: sale.id, reason: "Wrong item" })).rejects.toMatchObject({ status: 403 });
  await expect(voidBill({ gate: { ...boss, tenantId: b1.tenantId }, orderId: sale.id, reason: "x" })).rejects.toMatchObject({ status: 404 });
  await voidBill({ gate: boss, orderId: sale.id, reason: "Wrong item" });
  await expect(voidBill({ gate: boss, orderId: sale.id, reason: "Again" })).rejects.toMatchObject({ status: 409 });
  expect(await prisma.tillAdjustment.findMany({ where: { orderId: sale.id } })).toMatchObject([{ kind: "void", amountPaise: -10500 }]);
});

it("closes the shift with a reason for a difference, then the day, once", async () => {
  await moveCash({ gate: till, branchId, kind: "cash_out", amount: 50, reason: "Milk", key: crypto.randomUUID() });
  await expect(closeDay({ gate: boss, branch: a1, date: todayIst() })).rejects.toMatchObject({ extra: { code: "SHIFT_OPEN" } });
  const cash = await prisma.order.aggregate({ where: { branchId, source: "pos", paymentMethod: "cash", voidedAt: null }, _sum: { total: true } });
  const due = 1000 + cash._sum.total - 50;
  await expect(closeTill({ gate: till, branchId, countedCash: due - 10 })).rejects.toMatchObject({ extra: { code: "EXPLAIN", variancePaise: -1000 } });
  expect((await closeTill({ gate: till, branchId, countedCash: due })).variancePaise).toBe(0);

  const { summary } = await dayState({ gate: boss, branch: a1 });
  expect(summary.channels.till.paise).toBe(summary.sales.paise);
  expect(summary.backPaise).toBe(10500);
  expect(Object.values(summary.tenders).reduce((s, t) => s + t.paise, 0)).toBe(summary.sales.paise);
  const closes = await Promise.allSettled([1, 2].map(() => closeDay({ gate: boss, branch: a1, date: todayIst() })));
  expect(closes.filter((c) => c.status === "fulfilled")).toHaveLength(1);
});
