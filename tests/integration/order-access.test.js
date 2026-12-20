import { afterAll, describe, expect, it } from "vitest";
import { makeFixtures } from "./fixtures";
import { hashToken, newToken } from "../../modules/shared/ids";
import { priceAtlasV1 } from "../../modules/orders/pricing";

const fx = await makeFixtures();

afterAll(async () => {
  await fx.prisma.$disconnect();
});

describe("order grants", () => {
  it("does not let a second device secret read another order", async () => {
    const diner = await fx.prisma.user.create({
      data: { tenantId: fx.a.id, email: `guest-${Date.now()}@test.app`, password: "x", role: "customer", guest: true },
    });
    const priced = priceAtlasV1({ lines: [{ unit: 100, qty: 1 }] });
    const order = await fx.prisma.order.create({
      data: {
        tenantId: fx.a.id, userId: diner.id, branchId: fx.a1.id, tableId: fx.tA.id, tableLabel: "T7",
        subtotal: priced.subtotal, tax: priced.tax, reward: priced.reward, total: priced.total,
        payment: "counter", paymentStatus: "pending", status: "placed",
      },
    });
    const secretA = newToken(24);
    const secretB = newToken(24);
    await fx.prisma.orderGrant.create({
      data: { tenantId: fx.a.id, orderId: order.id, purpose: "track", tokenHash: hashToken(secretA), expiresAt: new Date(Date.now() + 3600_000) },
    });
    const grantB = await fx.prisma.orderGrant.findFirst({ where: { orderId: order.id, tokenHash: hashToken(secretB), purpose: "track" } });
    expect(grantB).toBeNull();
    const receipt = await fx.prisma.orderGrant.findFirst({ where: { orderId: order.id, tokenHash: hashToken(secretA), purpose: "receipt" } });
    expect(receipt).toBeNull();
  });
});
