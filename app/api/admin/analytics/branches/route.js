import { requireStaff } from "@/modules/access/guard";
import { compareOutlets } from "@/modules/reporting/reports";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => compareOutlets(await requireStaff("analytics.compare"), Object.fromEntries(query(req))));
