import { api, readJson } from "@/modules/shared/http";
import { AppError, notFound } from "@/modules/shared/errors";
import { assertSameOrigin } from "@/modules/access/origin";
import { currentDiner } from "@/modules/access/guard";
import { readBinding, servingBranch } from "@/modules/branches/context";
import { authorizeOrder } from "@/modules/tracking/access";
import { rateOrder, rateVisit } from "@/modules/orders/feedback";
import { clientIp, sharedLimit } from "@/lib/rateLimit";
import { getCurrentTenant } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const HOUR = 3_600_000;

export const POST = api(async (req) => {
  assertSameOrigin(req);
  const body = await readJson(req);
  const tenant = await getCurrentTenant();
  if (!tenant) throw new AppError("This café is not available.", 404);
  const diner = await currentDiner(tenant.id);
  if (body.orderId) {
    const order = await authorizeOrder({ tenantId: tenant.id, orderId: String(body.orderId), userId: diner?.id, purpose: "feedback" });
    if (!order) throw notFound("That order");
    return rateOrder({ order, body });
  }

  const mine = await sharedLimit(`feedback:${tenant.id}:${clientIp(req)}`, { limit: 3, windowMs: HOUR });
  const all = mine.ok && (await sharedLimit(`feedback:${tenant.id}`, { limit: 60, windowMs: HOUR }));
  if (!all?.ok) throw new AppError("Thank you, we have your feedback. Please try again in an hour.", 429);
  const branch = await servingBranch(tenant.id, await readBinding(tenant.id));
  return rateVisit({ tenantId: tenant.id, branchId: branch.id, diner, body });
});
