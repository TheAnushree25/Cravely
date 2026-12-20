import { requirePlatform } from "@/modules/access/guard";
import { choices } from "@/modules/platform/announcements";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The plans and cafés an announcement can be for.
export const GET = api(async () => {
  await requirePlatform("announcements", true);
  return choices();
});
