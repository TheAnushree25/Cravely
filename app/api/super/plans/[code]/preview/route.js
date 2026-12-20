import { requirePlatform } from "@/modules/access/guard";
import { previewPlan } from "@/modules/platform/plans";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// What a change would do, without saving it.
export const POST = api(async (req, { code }) => {
  await requirePlatform("plans", true);
  return previewPlan(code, await readJson(req));
});
