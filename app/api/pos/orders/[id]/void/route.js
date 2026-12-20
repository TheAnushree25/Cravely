import { requireTill } from "@/modules/pos/access";
import { assertSameOrigin } from "@/modules/access/origin";
import { voidBill } from "@/modules/pos/void";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// A manager voids a bill; a cashier can with a manager's PIN.
export const POST = api(async (req, params) => {
  assertSameOrigin(req);
  const { gate } = await requireTill("till.run");
  const { reason, approverId, pin } = await readJson(req);
  return voidBill({ gate, orderId: params.id, reason, approverId, pin });
});
