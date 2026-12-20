import { requireTill } from "@/modules/pos/access";
import { dayState } from "@/modules/pos/dayEnd";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const { gate, branch } = await requireTill("till.dayend", query(req).get("branchId"));
  return dayState({ gate, branch, date: query(req).get("date") || undefined });
});
