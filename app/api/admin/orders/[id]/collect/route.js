import { requireStaff } from "@/modules/access/guard";
import { assertSameOrigin } from "@/modules/access/origin";
import { collectPayment } from "@/modules/payments/service";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The guest pays at the counter. `total` is what the person at the till saw on the screen.
export const POST = api(async (req, params) => {
  assertSameOrigin(req);
  const gate = await requireStaff("orders.collect");
  const body = await readJson(req);
  const { order, paidOnline } = await collectPayment({
    gate, orderId: params.id, method: body.method, reference: body.reference, seenPaise: Number.isSafeInteger(body.total) ? body.total * 100 : null,
  });
  return { id: order.id, paymentStatus: order.paymentStatus, version: order.version, paidOnline };
});
