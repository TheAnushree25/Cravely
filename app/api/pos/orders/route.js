import { assertSameOrigin } from "@/modules/access/origin";
import { requireTill } from "@/modules/pos/access";
import { charge, findBills } from "@/modules/pos/charge";
import { text } from "@/modules/shared/errors";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The last bills of an outlet, or a search for one (?q=).
export const GET = api(async (req) => {
  const { tenant, branch } = await requireTill("till.run", query(req).get("branchId"));
  return { bills: await findBills({ tenant, branch, q: text(query(req).get("q"), 40) }) };
});

// Charges a bill.
export const POST = api(async (req) => {
  assertSameOrigin(req);
  const body = await readJson(req);
  const till = await requireTill("till.run", body.branchId);
  return charge({ ...till, body, key: text(req.headers.get("idempotency-key") || body.key, 120) });
});
