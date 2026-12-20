import { requirePlatform } from "@/modules/access/guard";
import { analytics } from "@/modules/platform/analytics/service";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await requirePlatform("analytics");
  return analytics(query(req).get("months"));
});
