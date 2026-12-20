import { requirePlatform } from "@/modules/access/guard";
import { disableMember } from "@/modules/platform/team";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => disableMember((await requirePlatform("team", true)).person, id));
