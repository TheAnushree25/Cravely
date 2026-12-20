import { requirePlatform } from "@/modules/access/guard";
import { reach } from "@/modules/platform/announcements";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// How many people in how many cafés would get an announcement right now.
export const GET = api(async (req) => {
  await requirePlatform("announcements", true);
  return reach(Object.fromEntries(query(req)));
});
