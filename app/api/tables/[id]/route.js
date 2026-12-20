import { prisma } from "@/lib/db";
import { getCurrentTenant } from "@/lib/tenant";
import { requireStaff } from "@/modules/access/guard";
import { notFound } from "@/modules/shared/errors";
import { api, readJson } from "@/modules/shared/http";
import { clearTable, removeTable, updateTable } from "@/modules/tables/service";

export const dynamic = "force-dynamic";

// Public: which table an old sticker (a plain link without a code) belongs to.
export const GET = api(async (_req, { id }) => {
  const tenant = await getCurrentTenant();
  const table = tenant && (await prisma.table.findFirst({
    where: { id, tenantId: tenant.id, active: true, legacyQrAllowed: true }, select: { id: true, label: true, branch: { select: { name: true } } },
  }));
  if (!table) throw notFound("That table");
  return { id: table.id, label: table.label, branchName: table.branch?.name || "" };
});

export const PATCH = api(async (req, { id }) => updateTable(await requireStaff("floor.layout"), id, await readJson(req)));

// Ends the sessions at this table.
export const POST = api(async (_req, { id }) => clearTable(await requireStaff("floor.layout"), id));

export const DELETE = api(async (_req, { id }) => removeTable(await requireStaff("floor.layout"), id));
