import { requireStaff } from "@/modules/access/guard";
import { activitySheet, listActivity } from "@/modules/activity/history";
import { csvResponse } from "@/modules/reporting/download";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const gate = await requireStaff("activity.view");
  const fields = Object.fromEntries(query(req));
  return fields.format === "csv" ? csvResponse(await activitySheet(gate, fields)) : listActivity(gate, fields);
});
