import { api, readJson } from "@/modules/shared/http";
import { AppError } from "@/modules/shared/errors";
import { assertSameOrigin } from "@/modules/access/origin";
import { currentDiner } from "@/modules/access/guard";
import { submitShare } from "@/modules/customers/shares";
import { getCurrentTenant } from "@/lib/tenant";

export const dynamic = "force-dynamic";

// The café looks at each post and gives the points (app/admin/shares).
export const POST = api(async (req) => {
  assertSameOrigin(req);
  const tenant = await getCurrentTenant();
  const diner = tenant && (await currentDiner(tenant.id));
  if (!diner) throw new AppError("Please sign in.", 401);
  const body = await readJson(req);
  return submitShare({ tenant, userId: diner.id, url: body.url, orderId: body.orderId });
});
