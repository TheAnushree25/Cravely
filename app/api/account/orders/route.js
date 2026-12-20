import { api, query } from "@/modules/shared/http";
import { AppError, wholeNumber } from "@/modules/shared/errors";
import { currentDiner } from "@/modules/access/guard";
import { historyFilters, orderHistory, PAGE } from "@/modules/orders/history";
import { getCurrentTenant } from "@/lib/tenant";

export const dynamic = "force-dynamic";

// ?q= &month=2026-12 &kind=dinein|pickup &status=open|completed|cancelled &cursor= &take=
export const GET = api(async (req) => {
  const tenant = await getCurrentTenant();
  const diner = tenant && (await currentDiner(tenant.id));
  if (!diner) throw new AppError("Please sign in.", 401);
  const params = query(req);
  return orderHistory({
    tenantId: tenant.id, userId: diner.id,
    filters: historyFilters((key) => params.get(key)),
    take: wholeNumber(params.get("take"), { min: 1, max: PAGE, fallback: PAGE }),
  });
});
