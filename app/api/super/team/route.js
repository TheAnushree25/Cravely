import { requirePlatform } from "@/modules/access/guard";
import { teamPage, inviteMember } from "@/modules/platform/team";
import { api, readJson } from "@/modules/shared/http";
import { inviteLink } from "@/modules/staff/links";

export const dynamic = "force-dynamic";

export const GET = api(async () => teamPage((await requirePlatform("team")).person));

export const POST = api(async (req) => {
  const { person } = await requirePlatform("team", true);
  return inviteLink(req, await inviteMember(person, await readJson(req)), "/api/super/invitation/open");
});
