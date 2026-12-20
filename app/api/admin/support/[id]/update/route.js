import { requireStaff } from "@/modules/access/guard";
import { cafeChange } from "@/modules/platform/support";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => {
  const gate = await requireStaff("support");
  return cafeChange(gate, id, await readJson(req));
});
