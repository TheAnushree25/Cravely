import { requirePlatform } from "@/modules/access/guard";
import { savePlan } from "@/modules/platform/plans";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const PUT = api(async (req, { code }) => {
  const { person } = await requirePlatform("plans", true);
  return savePlan(person, code, await readJson(req));
});
