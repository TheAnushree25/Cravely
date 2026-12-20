import { api, query, readJson } from "@/modules/shared/http";
import { AppError } from "@/modules/shared/errors";
import { assertSameOrigin } from "@/modules/access/origin";
import { currentDiner } from "@/modules/access/guard";
import { branchState } from "@/modules/branches/rules";
import { ensureDeviceKey, readBinding, servingBranch } from "@/modules/branches/context";
import { bagOf } from "@/modules/menu/merch";
import { getOrCreateCart, patchCart, serializeCart } from "@/modules/orders/cart";
import { getCurrentTenant } from "@/lib/tenant";

export const dynamic = "force-dynamic";

async function load(bag) {
  const tenant = await getCurrentTenant();
  if (!tenant) throw new AppError("This café is not available.", 404);
  const binding = await readBinding(tenant.id);
  const branch = await servingBranch(tenant.id, binding);
  const deviceKey = await ensureDeviceKey();
  const diner = await currentDiner(tenant.id);
  const cart = await getOrCreateCart({ tenantId: tenant.id, branchId: branch.id, deviceKey, userId: diner?.id, bag: bagOf(bag) });
  return { tenant, binding, branch, cart };
}

// ?bag=shop is the bag for shop goods, anything else the food bag.
export const GET = api(async (req) => {
  const { tenant, cart, binding, branch } = await load(query(req).get("bag"));
  const { accepting, reason } = branchState(branch);
  return {
    ...(await serializeCart(tenant, cart)),
    tableId: binding?.tableId || null, table: binding?.table?.label || null, branch: branch.name, accepting, reason,
  };
});

export const PATCH = api(async (req) => {
  assertSameOrigin(req);
  const body = await readJson(req);
  const { tenant, cart, branch } = await load(body.bag);
  const { accepting, reason } = branchState(branch);
  if (!accepting && ["add", "set"].includes(body.op)) throw new AppError(reason, 409);
  return patchCart({ tenant, cart, op: body.op, line: body.line || {}, expectedVersion: body.expectedVersion });
});
