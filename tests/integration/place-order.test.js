import { afterAll, describe, expect, it } from "vitest";
import { makeFixtures } from "./fixtures";
import { priceAtlasV1 } from "../../modules/orders/pricing";

const fx = await makeFixtures();

afterAll(async () => {
  await fx.prisma.$disconnect();
});

describe("place and settle", () => {
  it("creates one pending order and settles it once", async () => {
    const diner = await fx.prisma.user.create({
      data: { tenantId: fx.a.id, email: `diner-${Date.now()}@test.app`, password: "x", role: "customer", guest: true, phone: "9990001111" },
    });
    const priced = priceAtlasV1({ lines: [{ unit: 100, qty: 1 }] });
    const order = await fx.prisma.order.create({
      data: {
        tenantId: fx.a.id, userId: diner.id, branchId: fx.a1.id, tableId: fx.tA.id, tableLabel: "T7",
        subtotal: priced.subtotal, tax: priced.tax, reward: priced.reward, total: priced.total,
        payment: "counter", paymentStatus: "pending", status: "placed", orderNo: `MAIN-${Date.now()}`,
        totalPaise: priced.totalPaise, pricingVersion: priced.version,
      },
    });
    const first = await fx.prisma.order.updateMany({ where: { id: order.id, paymentStatus: "pending" }, data: { paymentStatus: "paid", paidAt: new Date() } });
    const second = await fx.prisma.order.updateMany({ where: { id: order.id, paymentStatus: "pending" }, data: { paymentStatus: "paid", paidAt: new Date() } });
    expect(first.count).toBe(1);
    expect(second.count).toBe(0);
    const paid = await fx.prisma.order.findUnique({ where: { id: order.id } });
    expect(paid.paymentStatus).toBe("paid");
  });
});
