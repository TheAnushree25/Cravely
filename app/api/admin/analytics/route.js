import { requireStaff } from "@/modules/access/guard";
import { analytics } from "@/modules/reporting/reports";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => analytics(await requireStaff("analytics.view"), Object.fromEntries(query(req))));
