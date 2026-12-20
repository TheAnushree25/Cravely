import { requireTill } from "@/modules/pos/access";
import { AppError } from "@/modules/shared/errors";
import { api, query } from "@/modules/shared/http";
import { approversFor } from "@/modules/staff/pin";

export const dynamic = "force-dynamic";

// Who can approve a discount or a void at this outlet, besides the person asking.
export const GET = api(async (req) => {
  const cap = query(req).get("for");
  if (!["till.discount.over", "till.void"].includes(cap)) throw new AppError("Unknown approval.");
  const { gate, branch } = await requireTill("till.run", query(req).get("branchId"));
  return { approvers: await approversFor({ tenantId: gate.tenantId, branchId: branch.id, cap, notId: gate.staff.id }) };
});
