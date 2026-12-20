import { prisma } from "@/lib/db";
import { can } from "@/modules/access/rules";
import { printPrefs } from "@/modules/branches/print";
import { requireTill } from "@/modules/pos/access";
import { METHODS, tillMenu } from "@/modules/pos/bill";
import { openShiftFor } from "@/modules/pos/drawer";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// What the till needs to start a bill: the menu of this outlet and what this person may do.
export const GET = api(async (req) => {
  const { gate, tenant, branch } = await requireTill("till.run", query(req).get("branchId"));
  const [menu, shift] = await Promise.all([tillMenu(prisma, { tenantId: tenant.id, branchId: branch.id }), openShiftFor(prisma, branch.id)]);
  return {
    ...menu, branch: { id: branch.id, name: branch.name }, methods: METHODS, shiftOpen: !!shift, printTicket: !!tenant.kotAutoPrint && printPrefs(branch).autoKitchen,
    discountLimit: can(gate.staff.role, "till.discount.over") ? 100 : tenant.cashierDiscountMax ?? 10, gstRate: tenant.gstRate ?? 5,
  };
});
