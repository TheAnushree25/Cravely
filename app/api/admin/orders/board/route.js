import { requireStaff } from "@/modules/access/guard";
import { board } from "@/modules/kitchen/service";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => board(await requireStaff("orders.view"), query(req).get("branchId")));
