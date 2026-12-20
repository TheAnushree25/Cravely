import { assertSameOrigin } from "@/modules/access/origin";
import { requireTill } from "@/modules/pos/access";
import { moveCash } from "@/modules/pos/shifts";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// Cash put into the drawer or taken out of it.
export const POST = api(async (req) => {
  assertSameOrigin(req);
  const body = await readJson(req);
  const { gate, branch } = await requireTill("till.shift", body.branchId);
  return moveCash({ gate, branchId: branch.id, kind: body.kind, amount: body.amount, reason: body.reason, key: body.key });
});
