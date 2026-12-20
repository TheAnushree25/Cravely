import { requirePlatform } from "@/modules/access/guard";
import { checkSlug } from "@/modules/platform/provisioning";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// Can a new café have this web address? Asked while it is being typed.
export const GET = api(async (req) => {
  await requirePlatform("cafes", true);
  return checkSlug(query(req).get("slug"));
});
