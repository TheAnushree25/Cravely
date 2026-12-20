import { requirePlatform } from "@/modules/access/guard";
import { listSubscriptions } from "@/modules/platform/subscriptions";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await requirePlatform("billing");
  return listSubscriptions(Object.fromEntries(query(req)));
});
