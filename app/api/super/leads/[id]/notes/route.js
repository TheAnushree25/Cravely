import { requirePlatform } from "@/modules/access/guard";
import { addNote } from "@/modules/platform/leads";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => {
  const { person } = await requirePlatform("leads", true);
  return addNote(person, id, await readJson(req));
});
