import { requireStaff } from "@/modules/access/guard";
import { api } from "@/modules/shared/http";
import { changeStatus } from "@/modules/staff/service";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => {
  const gate = await requireStaff("staff.deactivate.cashier");
  return changeStatus(gate, id, "deactivate");
});
