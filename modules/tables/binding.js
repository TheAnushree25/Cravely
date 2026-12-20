import { prisma } from "@/lib/db";
import { AppError, notFound } from "@/modules/shared/errors";
import { hashToken, newToken } from "@/modules/shared/ids";
import { branchState } from "@/modules/branches/rules";
import { serviceSwitches } from "@/modules/branches/switches";

const TTL_MS = 3 * 60 * 60 * 1000;

// Can someone at this table order from their phone right now?
function tableService(cafe, branch) {
  const state = branchState(branch);
  if (!state.accepting || serviceSwitches(cafe, branch).qr) return { accepting: state.accepting, reason: state.reason };
  return { accepting: false, reason: "Please order at the counter. Ordering from the table is switched off right now." };
}

export async function resolveScan({ tenant, code, tableId }) {
  if (!tenant) throw notFound("This café");
  let table = null;
  if (code) table = await prisma.table.findFirst({ where: { qrCode: code, tenantId: tenant.id }, include: { branch: true } });
  else if (tableId) {
    table = await prisma.table.findFirst({ where: { id: tableId, tenantId: tenant.id, legacyQrAllowed: true }, include: { branch: true } });
  }
  if (!table || !table.active || table.status === "out_of_service" || !table.branch || table.branch.archived || table.branch.tenantId !== tenant.id) {
    throw new AppError("This table code is not available. Please ask at the counter.", 404);
  }
  const { accepting, reason } = tableService(tenant, table.branch);
  return {
    table: { id: table.id, label: table.label, qrVersion: table.qrVersion, bindingEpoch: table.bindingEpoch },
    branch: { id: table.branch.id, name: table.branch.name, status: table.branch.status },
    cafe: { id: tenant.id, name: tenant.name, slug: tenant.slug },
    accepting, reason, browseOnly: !accepting,
  };
}

export async function bindDevice({ tenant, code, tableId, switchChoice, expectedContextVersion, expectedBindingId, current }) {
  const scan = await resolveScan({ tenant, code, tableId });
  if (current && current.tableId !== scan.table.id && (switchChoice !== "switch" || current.id !== expectedBindingId)) {
    throw new AppError("Confirm the table switch before continuing.", 409, { code: "SWITCH_REQUIRED", current: current.table.label, currentBranch: current.branch.name, expectedBindingId: current.id, next: scan.table.label });
  }
  if (current && expectedContextVersion && current.contextVersion !== expectedContextVersion) {
    throw new AppError("This table session changed. Refresh and try again.", 409);
  }
  if (current?.tableId === scan.table.id) return { token: null, binding: current, scan };
  const token = newToken(24);
  const binding = await prisma.$transaction(async tx => {
    if (current) {
      const changed = await tx.tableBinding.updateMany({ where: { id: current.id, revokedAt: null }, data: { revokedAt: new Date() } });
      if (!changed.count) throw new AppError("Your table changed. Please scan again.", 409);
    }
    return tx.tableBinding.create({
      data: {
        tokenHash: hashToken(token),
        tenantId: tenant.id,
        branchId: scan.branch.id,
        tableId: scan.table.id,
        qrVersion: scan.table.qrVersion,
        bindingEpoch: scan.table.bindingEpoch,
        expiresAt: new Date(Date.now() + TTL_MS),
      },
      include: { table: true, branch: true },
    });
  });
  return { token, binding, scan };
}

export function publicBinding(binding, cafe) {
  if (!binding) return null;
  return {
    tableId: binding.tableId,
    table: binding.table.label,
    branchId: binding.branchId,
    branch: binding.branch.name,
    contextVersion: binding.contextVersion,
    expiresAt: binding.expiresAt,
    accepting: tableService(cafe, binding.branch).accepting,
  };
}
