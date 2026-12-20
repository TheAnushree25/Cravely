import { requireStaff } from "@/modules/access/guard";
import { api, readJson } from "@/modules/shared/http";
import { resetPin } from "@/modules/staff/service";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => {
  const gate = await requireStaff("staff.deactivate.cashier");
  return resetPin(gate, id, await readJson(req));
});
