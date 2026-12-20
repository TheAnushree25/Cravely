import { assertSameOrigin } from "@/modules/access/origin";
import { guestBuyer, openBag } from "@/modules/orders/checkout";
import { placeOrder } from "@/modules/orders/place";
import { api, readJson } from "@/modules/shared/http";
import { issueOrderGrants, persistGrantCookie } from "@/modules/tracking/access";

export const dynamic = "force-dynamic";

// Places the order the guest just reviewed, to be paid at the counter. Signed-in guests and
// guests with only a mobile number both come here; paying online has its own address.
export const POST = api(async (req) => {
  assertSameOrigin(req);
  const body = await readJson(req);
  const bag = await openBag(body.bag);
  const buyer = bag.diner || (await guestBuyer(req, bag, body.guest));
  const { order } = await placeOrder({
    tenant: bag.tenant, actor: buyer, binding: bag.binding, cart: bag.cart, quoteId: body.quoteId, payment: "counter", guest: !bag.diner,
    key: req.headers.get("idempotency-key"),
  });
  await persistGrantCookie(await issueOrderGrants({ tenantId: bag.tenant.id, orderId: order.id }));
  return { id: order.id, orderNo: order.orderNo, total: order.total, status: order.status, paymentStatus: order.paymentStatus };
});
