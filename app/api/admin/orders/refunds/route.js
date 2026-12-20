import { requireStaff } from "@/modules/access/guard";
import { assertSameOrigin } from "@/modules/access/origin";
import { recordRefund, refundList } from "@/modules/payments/refundReview";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// Money guests should get back.
export const GET = api(async (req) => ({ refunds: await refundList(await requireStaff("orders.refund"), query(req).get("branchId")) }));

// Writes down what somebody did about one of them. No money moves by itself.
export const POST = api(async (req) => {
  assertSameOrigin(req);
  const gate = await requireStaff("orders.refund");
  return recordRefund(gate, await readJson(req));
});
