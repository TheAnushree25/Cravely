import { requirePlatform } from "@/modules/access/guard";
import { peoplePage } from "@/modules/platform/users";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// ?q= &role= guest | cashier | manager | owner &cafe= its id &after= the last person seen
export const GET = api(async (req) => peoplePage((await requirePlatform("users")).person, Object.fromEntries(query(req))));
