import { prisma } from "@/lib/db";
import { requireStaff, staffBranch } from "@/modules/access/guard";
import { AppError } from "@/modules/shared/errors";

// Every till action starts here: signed in, allowed to do it, at an outlet they work at,
// and the café has the till switched on.
export async function requireTill(cap, branchId) {
  const gate = await requireStaff(cap);
  const tenant = await prisma.tenant.findUnique({ where: { id: gate.tenantId } });
  if (!tenant.posEnabled) throw new AppError("The till isn't switched on for this café.", 403, { code: "TILL_OFF" });
  return { gate, tenant, branch: await staffBranch(gate, branchId) };
}
