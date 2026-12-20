import { prisma } from "@/lib/db";
import { getHostTenant } from "@/lib/tenant";
import { requireStaff } from "@/modules/access/guard";
import { readBinding, servingBranch } from "@/modules/branches/context";
import { branchState } from "@/modules/branches/rules";
import { branchCatalogue, forGuests } from "@/modules/menu/catalogue";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

const categoriesOf = (tenantId) => prisma.category.findMany({ where: { tenantId }, select: { id: true, label: true }, orderBy: [{ sort: "asc" }, { label: "asc" }] });

// The menu guests see at the outlet that serves them. The team gets every item with ?all=1.
export const GET = api(async (req) => {
  const team = query(req).get("all") === "1" && (await requireStaff("menu.view").catch(() => null));
  if (team) {
    const [categories, items] = await Promise.all([categoriesOf(team.tenantId), branchCatalogue({ tenantId: team.tenantId, includeHidden: true })]);
    return { categories, items, branch: null, table: null, accepting: true };
  }
  const tenant = await getHostTenant();
  if (!tenant) return { categories: [], items: [] };
  if (tenant.status !== "active") return { suspended: true, name: tenant.name, categories: [], items: [] };

  const binding = await readBinding(tenant.id);
  const branch = await servingBranch(tenant.id, binding);
  const [categories, items] = await Promise.all([categoriesOf(tenant.id), branchCatalogue({ tenantId: tenant.id, branchId: branch.id })]);
  return {
    categories, items: forGuests(branch, items),
    branch: { id: branch.id, name: branch.name, status: branch.status },
    table: binding ? { id: binding.tableId, label: binding.table.label } : null,
    accepting: branchState(branch).accepting,
  };
});
