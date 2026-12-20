import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { requireStaff, staffBranch } from "@/modules/access/guard";
import { printPrefs } from "@/modules/branches/print";
import { LIVE_ORDERS } from "@/modules/branches/rules";
import { api, query, readJson } from "@/modules/shared/http";
import { tableUrl } from "@/modules/tables/codes";
import { byLabel } from "@/modules/tables/rules";
import { addTables } from "@/modules/tables/service";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const gate = await requireStaff("floor.view");
  const branch = await staffBranch(gate, query(req).get("branchId"));
  const [tables, cafe, live] = await Promise.all([
    prisma.table.findMany({ where: { tenantId: gate.tenantId, branchId: branch.id }, include: { _count: { select: { orders: true } } } }),
    prisma.tenant.findUnique({ where: { id: gate.tenantId }, select: { name: true, slug: true } }),
    prisma.order.groupBy({ by: ["tableId"], where: { branchId: branch.id, tableId: { not: null }, status: { in: LIVE_ORDERS } }, _count: { _all: true } }),
  ]);
  const host = (await headers()).get("host");
  const openOrders = new Map(live.map((row) => [row.tableId, row._count._all]));
  const { card } = printPrefs(branch);
  return tables.sort(byLabel).map((t) => ({
    id: t.id, label: t.label, seats: t.seats, active: t.active && t.status !== "out_of_service", status: t.status, branchId: t.branchId,
    orders: t._count.orders, openOrders: openOrders.get(t.id) || 0, qrVersion: t.qrVersion, cafe: cafe.name, branch: branch.name, card,
    url: t.qrCode ? tableUrl({ host, slug: cafe.slug, code: t.qrCode }) : null,
  }));
});

export const POST = api(async (req) => {
  const gate = await requireStaff("floor.layout");
  const body = await readJson(req);
  return addTables(gate, (await staffBranch(gate, body.branchId)).id, body);
});
