import { requirePlatform } from "@/modules/access/guard";
import { enableMember } from "@/modules/platform/team";
import { api } from "@/modules/shared/http";
import { inviteLink } from "@/modules/staff/links";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => {
  const { person } = await requirePlatform("team", true);
  return inviteLink(req, await enableMember(person, id), "/api/super/invitation/open");
});
