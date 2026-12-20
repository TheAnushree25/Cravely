import { requirePlatform } from "@/modules/access/guard";
import { changeState } from "@/modules/platform/cafes";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// Opens, suspends or brings back a café: { move: "open" | "suspend" | "resume", reason }
export const POST = api(async (req, { id }) => {
  const { person } = await requirePlatform("cafes", true);
  return changeState(person, id, await readJson(req));
});
