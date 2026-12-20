import { requireStaff } from "@/modules/access/guard";
import { cafeAnswer } from "@/modules/platform/support";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => {
  const gate = await requireStaff("support");
  return cafeAnswer(gate, id, await readJson(req));
});
