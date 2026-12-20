import { requirePlatform } from "@/modules/access/guard";
import { signOutMember } from "@/modules/platform/team";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => signOutMember((await requirePlatform("team", true)).person, id));
