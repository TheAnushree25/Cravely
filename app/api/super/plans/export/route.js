import { recordAudit } from "@/lib/audit";
import { requirePlatform } from "@/modules/access/guard";
import { listPlans } from "@/modules/platform/plans";
import { csvResponse } from "@/modules/reporting/download";
import { api } from "@/modules/shared/http";
import { todayIst } from "@/modules/shared/time";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  const { person } = await requirePlatform("plans");
  const rows = await listPlans();
  await recordAudit({ person, action: "plan.export", meta: { rows: rows.length } });
  return csvResponse({ name: `cravely-plans-${todayIst()}.csv`, rows, columns: [
    { label: "Plan", key: "name" },
    { label: "Price a month", key: "price" },
    { label: "Price a month, paid yearly", key: "yearly" },
    { label: "Outlets", value: (p) => p.maxBranches ?? "No limit" },
    { label: "People", value: (p) => p.maxStaff ?? "No limit" },
    { label: "Add-ons", value: (p) => p.addOns.map((a) => `${a.name} ${a.price}`).join("; ") },
    { label: "Cafés", key: "cafes" },
    { label: "New cafés can choose it", value: (p) => (p.active ? "Yes" : "No") },
  ] });
});
