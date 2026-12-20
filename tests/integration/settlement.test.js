import { afterAll, describe, expect, it } from "vitest";
import { makeFixtures } from "./fixtures";
import { settleOrder } from "../../modules/payments/settlement";
import { priceAtlasV1 } from "../../modules/orders/pricing";

const fx = await makeFixtures();

afterAll(async () => {
  await fx.prisma.$disconnect();
});

describe("settlement", () => {
  it("settles a pending order once and ignores a duplicate callback", async () => {
    const diner = await fx.prisma.user.create({
      data: { tenantId: fx.a.id, email: `pay-${Date.now()}@test.app`, password: "x", role: "customer", guest: true },
    });
    const priced = priceAtlasV1({ lines: [{ unit: 200, qty: 1 }] });
    const order = await fx.prisma.order.create({
      data: {
        tenantId: fx.a.id, userId: diner.id, branchId: fx.a1.id,
        subtotal: priced.subtotal, tax: priced.tax, reward: priced.reward, total: priced.total,
        payment: "counter", paymentStatus: "pending", status: "placed", orderNo: `SET-${Date.now()}`,
        totalPaise: priced.totalPaise, pricingVersion: priced.version,
      },
    });
    await expect(settleOrder({ orderId: order.id, amountPaise: priced.totalPaise - 1 })).rejects.toMatchObject({ status: 409 });
    await expect(settleOrder({ orderId: order.id, currency: "USD" })).rejects.toMatchObject({ status: 409 });
    const first = await settleOrder({ orderId: order.id, eventId: `evt-${order.id}`, provider: "test" });
    const second = await settleOrder({ orderId: order.id, eventId: `evt-${order.id}`, provider: "test" });
    expect(first.alreadyPaid).toBe(false);
    expect(second.alreadyPaid || second.replay).toBeTruthy();
    const paid = await fx.prisma.order.findUnique({ where: { id: order.id } });
    expect(paid.paymentStatus).toBe("paid");
    const events = await fx.prisma.paymentEvent.findMany({ where: { orderId: order.id } });
    expect(events).toHaveLength(1);
  });
});
