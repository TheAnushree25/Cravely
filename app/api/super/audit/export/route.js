import { requirePlatform } from "@/modules/access/guard";
import { auditCsv } from "@/modules/platform/audit";
import { api, query } from "@/modules/shared/http";
import { todayIst } from "@/modules/shared/time";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const { person } = await requirePlatform("audit");
  return new Response(await auditCsv(person, Object.fromEntries(query(req))), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="audit-log-${todayIst()}.csv"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    },
  });
});
