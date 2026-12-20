import { requirePlatform } from "@/modules/access/guard";
import { overview } from "@/modules/platform/analytics/dashboard";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The first page of the platform, as much of it as this person may see.
export const GET = api(async () => {
  const { person } = await requirePlatform();
  return overview(person);
});
