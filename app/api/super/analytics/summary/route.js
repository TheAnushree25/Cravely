import { requirePlatform } from "@/modules/access/guard";
import { inWords } from "@/modules/platform/analytics/service";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The numbers in three sentences, when an AI account is set up.
export const POST = api(async (req) => {
  const { person } = await requirePlatform("analytics");
  return { lines: await inWords(person, query(req).get("months")) };
});
