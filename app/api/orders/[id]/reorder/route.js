import { api, readJson } from "@/modules/shared/http";
import { AppError } from "@/modules/shared/errors";
import { assertSameOrigin } from "@/modules/access/origin";
import { currentDiner } from "@/modules/access/guard";
import { branchState } from "@/modules/branches/rules";
import { ensureDeviceKey, readBinding, servingBranch } from "@/modules/branches/context";
import { commitReorder, previewReorder } from "@/modules/orders/reorder";
import { getCurrentTenant } from "@/lib/tenant";

export const dynamic = "force-dynamic";

// body: { replace } shows what would happen; with commit and the confirmation from that
// answer it happens. Nothing from the old order but the items themselves is used: no table,
// promo, points or payment.
export const POST = api(async (req, params) => {
  assertSameOrigin(req);
  const tenant = await getCurrentTenant();
  const diner = tenant && (await currentDiner(tenant.id));
  if (!diner) throw new AppError("Please sign in.", 401);
  const branch = await servingBranch(tenant.id, await readBinding(tenant.id));
  const { accepting, reason } = branchState(branch);
  if (!accepting) throw new AppError(reason, 409);
  const body = await readJson(req);
  const input = { tenant, branch, userId: diner.id, orderId: params.id, deviceKey: await ensureDeviceKey(), replace: body.replace === true };
  return body.commit === true ? commitReorder({ ...input, confirmation: body.confirmation }) : previewReorder(input);
});
