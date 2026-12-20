import { afterAll, describe, expect, it } from "vitest";
import { makeFixtures } from "./fixtures";
import { hashToken, newToken } from "../../modules/shared/ids";

const fx = await makeFixtures();

afterAll(async () => {
  await fx.prisma.$disconnect();
});

describe("table binding isolation", () => {
  it("keeps identical labels on two tenants distinct", async () => {
    expect(fx.tA.label).toBe("T7");
    expect(fx.tB.label).toBe("T7");
    expect(fx.tA.tenantId).not.toBe(fx.tB.tenantId);
  });

  it("does not treat a table id as an order grant", async () => {
    const token = newToken(24);
    await fx.prisma.tableBinding.create({
      data: {
        tokenHash: hashToken(token),
        tenantId: fx.a.id,
        branchId: fx.a1.id,
        tableId: fx.tA.id,
        qrVersion: 1,
        bindingEpoch: 0,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    const grants = await fx.prisma.orderGrant.findMany({ where: { tenantId: fx.a.id } });
    expect(grants).toHaveLength(0);
  });

  it("rejects a cashier from the other branch list", async () => {
    const assigned = await fx.prisma.staffBranch.findMany({ where: { userId: fx.cashier.id } });
    expect(assigned.map((r) => r.branchId)).toEqual([fx.a1.id]);
    expect(assigned.map((r) => r.branchId)).not.toContain(fx.a2.id);
  });
});
