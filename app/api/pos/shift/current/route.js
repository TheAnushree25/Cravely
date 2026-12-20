import { requireTill } from "@/modules/pos/access";
import { tillState } from "@/modules/pos/shifts";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const { gate, branch } = await requireTill("till.shift", query(req).get("branchId"));
  return tillState({ gate, branch, cursor: query(req).get("cursor") });
});
