import { requirePlatform } from "@/modules/access/guard";
import { newOwnerLink } from "@/modules/platform/cafes";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => {
  const { person } = await requirePlatform("cafes", true);
  return newOwnerLink(person, id, await readJson(req), req.headers.get("host"));
});
