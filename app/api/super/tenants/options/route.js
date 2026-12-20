import { requirePlatform } from "@/modules/access/guard";
import { setupOptions } from "@/modules/platform/provisioning";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// What the "set up a café" form starts with.
export const GET = api(async (req) => {
  const { person } = await requirePlatform("cafes", true);
  return setupOptions(person, query(req).get("lead"), req.headers.get("host"));
});
