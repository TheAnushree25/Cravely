import { requirePlatform } from "@/modules/access/guard";
import { auditPage } from "@/modules/platform/audit";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// ?person= &kind= &cafe= &from= &to= &after= the last entry seen
export const GET = api(async (req) => { await requirePlatform("audit"); return auditPage(Object.fromEntries(query(req))); });
