import { assertSameOrigin } from "@/modules/access/origin";
import { requireTill } from "@/modules/pos/access";
import { closeDay } from "@/modules/pos/dayEnd";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => {
  assertSameOrigin(req);
  const body = await readJson(req);
  const { gate, branch } = await requireTill("till.dayend", body.branchId);
  return closeDay({ gate, branch, date: body.date });
});
