import { requirePlatform } from "@/modules/access/guard";
import { search } from "@/modules/platform/search";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => search((await requirePlatform(null)).person, query(req).get("q")));
