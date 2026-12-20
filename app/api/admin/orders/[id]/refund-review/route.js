import { requireStaff } from "@/modules/access/guard";
import { assertSameOrigin } from "@/modules/access/origin";
import { recordRefund } from "@/modules/payments/refundReview";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The refund of one cancelled order: being looked into, or paid back.
export const POST = api(async (req, params) => {
  assertSameOrigin(req);
  const gate = await requireStaff("orders.refund");
  return recordRefund(gate, { ...(await readJson(req)), kind: "order", id: params.id });
});
