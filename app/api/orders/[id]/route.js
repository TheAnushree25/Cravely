import { requireStaff } from "@/modules/access/guard";
import { assertSameOrigin } from "@/modules/access/origin";
import { advanceOrder } from "@/modules/kitchen/service";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The next step for a ticket: start, ready, handed over, or cancelled with a reason.
export const PATCH = api(async (req, params) => {
  assertSameOrigin(req);
  const body = await readJson(req);
  const gate = await requireStaff(body.status === "cancelled" ? "orders.cancel" : "orders.advance");
  const order = await advanceOrder({ gate, orderId: params.id, to: body.status, expectedVersion: body.expectedVersion, reason: body.reason });
  return { id: order.id, status: order.status, version: order.version, refundState: order.refundState };
});
