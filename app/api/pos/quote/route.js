import { prisma } from "@/lib/db";
import { assertSameOrigin } from "@/modules/access/origin";
import { requireTill } from "@/modules/pos/access";
import { billView, priceBill } from "@/modules/pos/bill";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The bill with today's prices. Nothing is saved.
export const POST = api(async (req) => {
  assertSameOrigin(req);
  const body = await readJson(req);
  const till = await requireTill("till.run", body.branchId);
  return billView(await priceBill(prisma, { ...till, body }));
});
