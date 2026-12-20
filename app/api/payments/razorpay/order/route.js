import { prisma } from "@/lib/db";
import { isPaymentsConfigured } from "@/lib/payments";
import { getCurrentTenant } from "@/lib/tenant";
import { currentDiner } from "@/modules/access/guard";
import { assertSameOrigin } from "@/modules/access/origin";
import { openBag } from "@/modules/orders/checkout";
import { placeOrder } from "@/modules/orders/place";
import { startPayment } from "@/modules/payments/service";
import { AppError, notFound } from "@/modules/shared/errors";
import { api, readJson } from "@/modules/shared/http";
import { issueOrderGrants, persistGrantCookie } from "@/modules/tracking/access";

export const dynamic = "force-dynamic";

// Opens an online payment: for the bag just reviewed (`quoteId`), or again for an order that
// wasn't paid the first time (`resumeId`).
export const POST = api(async (req) => {
  assertSameOrigin(req);
  if (!isPaymentsConfigured()) throw new AppError("Paying online isn't possible here yet. Please pay at the counter.", 503);
  const body = await readJson(req);
  let order;
  if (body.resumeId) {
    const tenant = await getCurrentTenant();
    const diner = tenant && (await currentDiner(tenant.id));
    if (!diner) throw new AppError("Please sign in.", 401);
    order = await prisma.order.findFirst({ where: { id: String(body.resumeId), tenantId: tenant.id, userId: diner.id, payment: "online" } });
    if (!order) throw notFound("That order");
  } else {
    const { tenant, diner, cart, binding } = await openBag(body.bag);
    if (!diner) throw new AppError("Please sign in to pay online.", 401);
    ({ order } = await placeOrder({ tenant, actor: diner, binding, cart, quoteId: body.quoteId, payment: "online", guest: false, key: req.headers.get("idempotency-key") }));
    await persistGrantCookie(await issueOrderGrants({ tenantId: tenant.id, orderId: order.id }));
  }
  if (order.paymentStatus === "paid") return { orderId: order.id, paid: true };
  return startPayment(order);
});
