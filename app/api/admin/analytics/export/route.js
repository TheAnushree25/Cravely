import { requireStaff } from "@/modules/access/guard";
import { csvResponse } from "@/modules/reporting/download";
import { itemsSheet, salesSheet } from "@/modules/reporting/reports";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const gate = await requireStaff("analytics.view");
  const fields = Object.fromEntries(query(req));
  return csvResponse(await (fields.sheet === "items" ? itemsSheet : salesSheet)(gate, fields));
});
