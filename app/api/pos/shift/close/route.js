import { assertSameOrigin } from "@/modules/access/origin";
import { requireTill } from "@/modules/pos/access";
import { closeTill } from "@/modules/pos/shifts";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => {
  assertSameOrigin(req);
  const body = await readJson(req);
  const { gate, branch } = await requireTill("till.shift", body.branchId);
  return closeTill({ gate, branchId: branch.id, shiftId: body.shiftId, countedCash: body.countedCash, note: body.note });
});
