import { requirePlatform } from "@/modules/access/guard";
import { changeTeamRole } from "@/modules/platform/team";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => {
  const { person } = await requirePlatform("team", true);
  return changeTeamRole(person, id, (await readJson(req)).role);
});
