import { requirePlatform } from "@/modules/access/guard";
import { onePerson } from "@/modules/platform/users";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req, { id }) => onePerson((await requirePlatform("users")).person, id));
