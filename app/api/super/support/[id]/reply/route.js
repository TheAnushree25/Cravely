import { requirePlatform } from "@/modules/access/guard";
import { answer } from "@/modules/platform/support";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => {
  const { person } = await requirePlatform("support", true);
  return answer(person, id, await readJson(req));
});
