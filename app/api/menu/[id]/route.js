import { getCurrentTenant } from "@/lib/tenant";
import { readBinding, servingBranch } from "@/modules/branches/context";
import { branchCatalogue, forGuests } from "@/modules/menu/catalogue";
import { notFound } from "@/modules/shared/errors";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// One item as the menu shows it. What is hidden or not sold at this outlet isn't there, also
// for somebody who kept the address.
export const GET = api(async (_req, { id }) => {
  const tenant = await getCurrentTenant();
  if (tenant?.status !== "active") throw notFound("That item");
  const branch = await servingBranch(tenant.id, await readBinding(tenant.id));
  const [item] = forGuests(branch, await branchCatalogue({ tenantId: tenant.id, branchId: branch.id, itemId: id }));
  if (!item) throw notFound("That item");
  return item;
});
