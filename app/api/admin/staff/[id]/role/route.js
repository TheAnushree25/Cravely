import { requireStaff } from "@/modules/access/guard";
import { api, readJson } from "@/modules/shared/http";
import { changeRole } from "@/modules/staff/service";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => {
  const gate = await requireStaff("staff.manage");
  return changeRole(gate, id, (await readJson(req)).role);
});
