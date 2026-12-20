import { prisma } from "@/lib/db";
import { can } from "@/modules/access/rules";
import { salesSummary } from "@/modules/reporting/metrics";
import { notFound } from "@/modules/shared/errors";
import { parseList } from "@/modules/shared/json";
import { dayRange, todayIst } from "@/modules/shared/time";
import { printPrefs } from "./print";
import { branchState, cleanHours, DEFAULT_HOURS, LIVE_ORDERS } from "./rules";

const ORDER = [{ sort: "asc" }, { createdAt: "asc" }];

const summary = (b) => ({
  id: b.id, name: b.name, code: b.code, address: b.address, phone: b.phone,
  status: b.status, pausedUntil: b.pausedUntil, archived: b.archived, state: branchState(b),
});

// An outlet with everything its own page can change. `rev` goes back with every save.
export const outletSettings = (b) => ({
  ...summary(b), rev: b.settingsRev, hours: cleanHours(parseList(b.hours)) || DEFAULT_HOURS, enforceHours: b.enforceHours,
  dineInOn: b.dineInOn, pickupOn: b.pickupOn, hands: b.hands, handoffMins: b.handoffMins, print: printPrefs(b), gstin: b.gstin || "",
});

const salesToday = (gate, id) => salesSummary({ tenantId: gate.tenantId, branchIds: [id], ...dayRange(todayIst()) });

// Archived outlets are only listed for someone who could bring them back.
export async function listBranches(gate, { archived = false } = {}) {
  const rows = await prisma.branch.findMany({
    where: {
      tenantId: gate.tenantId, ...(archived && can(gate.staff.role, "branch.create") ? {} : { archived: false }),
      ...(gate.branchIds ? { id: { in: gate.branchIds } } : {}),
    },
    orderBy: ORDER,
    include: { _count: { select: { tables: { where: { active: true } }, orders: { where: { status: { in: LIVE_ORDERS } } } } } },
  });
  const sales = await Promise.all(rows.map((b) => (b.archived ? null : salesToday(gate, b.id))));
  return rows.map((b, i) => ({ ...summary(b), tables: b._count.tables, openOrders: b._count.orders, today: sales[i] }));
}

export async function outletDetail(gate, id) {
  const branch = (gate.branchIds === null || gate.branchIds.includes(id)) && (await prisma.branch.findFirst({ where: { id, tenantId: gate.tenantId } }));
  if (!branch) throw notFound("That outlet");
  const here = { tenantId: gate.tenantId, branchId: id };
  const [cafe, today, openOrders, recent, inService, outOfService, ownPrices, team] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: gate.tenantId }, select: { dineInOn: true, pickupOn: true, gstin: true, gstRate: true } }),
    salesToday(gate, id),
    prisma.order.count({ where: { ...here, status: { in: LIVE_ORDERS } } }),
    prisma.order.findMany({
      where: here, orderBy: { createdAt: "desc" }, take: 8,
      select: { id: true, orderNo: true, invoiceNo: true, status: true, paymentStatus: true, total: true, totalPaise: true, source: true, fulfilment: true, tableLabel: true, createdAt: true },
    }),
    prisma.table.count({ where: { ...here, active: true } }),
    prisma.table.count({ where: { ...here, active: false } }),
    prisma.branchItem.count({ where: { branchId: id, OR: [{ priceOverride: { not: null } }, { priceOverridePaise: { not: null } }] } }),
    prisma.user.findMany({
      where: { tenantId: gate.tenantId, role: { in: ["manager", "cashier"] }, staffStatus: { not: "disabled" }, branches: { some: { branchId: id } } },
      select: { id: true, name: true, email: true, role: true }, orderBy: [{ role: "desc" }, { name: "asc" }],
    }),
  ]);
  return { ...outletSettings(branch), cafe, today, openOrders, recent, tables: { inService, outOfService }, ownPrices, team: team.map((u) => ({ id: u.id, name: u.name || u.email, role: u.role })) };
}
