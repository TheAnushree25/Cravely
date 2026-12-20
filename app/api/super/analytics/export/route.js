import { recordAudit } from "@/lib/audit";
import { requirePlatform } from "@/modules/access/guard";
import { analytics } from "@/modules/platform/analytics/service";
import { csvResponse } from "@/modules/reporting/download";
import { api, query } from "@/modules/shared/http";
import { todayIst } from "@/modules/shared/time";

export const dynamic = "force-dynamic";

// Rupees. What was lost is written as a plain amount under its own heading.
const rupees = (key) => (r) => (r[key] === null ? "" : Math.abs(r[key]) / 100);
const COLUMNS = [
  { label: "Month", key: "month" }, { label: "Monthly income at the start", value: rupees("opening") }, { label: "New", value: rupees("new") }, { label: "Upgrades", value: rupees("expansion") },
  { label: "Returned", value: rupees("reactivation") }, { label: "Lost to downgrades", value: rupees("contraction") }, { label: "Lost to cafés that left", value: rupees("churn") },
  { label: "Monthly income at the end", value: rupees("closing") }, { label: "Cafés paying", key: "paying" }, { label: "Café sales", value: rupees("paise") }, { label: "Café orders", key: "orders" },
];

export const GET = api(async (req) => {
  const { person } = await requirePlatform("analytics");
  const { span, rows, salesLine } = await analytics(query(req).get("months"));
  await recordAudit({ person, action: "analytics.export", meta: { months: span } });
  return csvResponse({ name: `cravely-analytics-${todayIst()}.csv`, rows: rows.map((r, i) => ({ ...r, ...salesLine[i] })), columns: COLUMNS });
});
