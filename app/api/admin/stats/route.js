import { requireStaff } from "@/modules/access/guard";
import { overview } from "@/modules/reporting/reports";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => overview(await requireStaff("dashboard.view"), Object.fromEntries(query(req))));
