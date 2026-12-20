import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";

export async function makeFixtures(prisma = new PrismaClient()) {
  if (!process.env.TEST_DATABASE_URL || process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL) {
    throw new Error("Use npm run test:integration with TEST_DATABASE_URL set to a disposable database.");
  }
  const password = await bcrypt.hash("password", 4);
  const a = await prisma.tenant.create({ data: { name: "Alpha Cafe", slug: `alpha-${randomUUID()}`, status: "active" } });
  const b = await prisma.tenant.create({ data: { name: "Beta Cafe", slug: `beta-${randomUUID()}`, status: "active" } });
  const a1 = await prisma.branch.create({ data: { tenantId: a.id, name: "Alpha Main", code: "MAIN" } });
  const a2 = await prisma.branch.create({ data: { tenantId: a.id, name: "Alpha Annex", code: "ANX" } });
  const b1 = await prisma.branch.create({ data: { tenantId: b.id, name: "Beta Main", code: "MAIN" } });
  const tA = await prisma.table.create({ data: { tenantId: a.id, branchId: a1.id, label: "T7", qrCode: `a-${randomUUID()}`, legacyQrAllowed: true } });
  const tB = await prisma.table.create({ data: { tenantId: b.id, branchId: b1.id, label: "T7", qrCode: `b-${randomUUID()}`, legacyQrAllowed: true } });
  const owner = await prisma.user.create({ data: { tenantId: a.id, email: `owner-${randomUUID()}@test.app`, password, role: "owner", name: "Owner" } });
  const cashier = await prisma.user.create({ data: { tenantId: a.id, email: `cash-${randomUUID()}@test.app`, password, role: "cashier", name: "Cashier" } });
  await prisma.staffBranch.create({ data: { userId: cashier.id, branchId: a1.id } });
  const disabled = await prisma.user.create({ data: { tenantId: a.id, email: `off-${randomUUID()}@test.app`, password, role: "manager", staffStatus: "disabled" } });
  return { prisma, a, b, a1, a2, b1, tA, tB, owner, cashier, disabled };
}
