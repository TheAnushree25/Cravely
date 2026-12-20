import { getCurrentTenant } from "@/lib/tenant";
import { currentDiner } from "@/modules/access/guard";
import { notFound } from "@/modules/shared/errors";
import { api } from "@/modules/shared/http";
import { authorizeOrder } from "@/modules/tracking/access";
import { trackingSnapshot } from "@/modules/tracking/snapshot";

export const dynamic = "force-dynamic";

export const GET = api(async (_req, params) => {
  const tenant = await getCurrentTenant();
  if (!tenant) throw notFound("That order");
  const diner = await currentDiner(tenant.id);
  const order = await authorizeOrder({ tenantId: tenant.id, orderId: params.id, userId: diner?.id, purpose: "track" });
  if (!order) throw notFound("That order");
  return trackingSnapshot(order);
});
