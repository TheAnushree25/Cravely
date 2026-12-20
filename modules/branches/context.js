import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { hashToken, newToken } from "@/modules/shared/ids";
import { ensureDefaultBranch } from "@/modules/branches/service";

export const TABLE_COOKIE = "atlas_table";
export const DEVICE_COOKIE = "atlas_device";
export const GRANT_COOKIE = "atlas_grant";

const cookieBase = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

export async function readBinding(tenantId) {
  const jar = await cookies();
  const token = jar.get(TABLE_COOKIE)?.value;
  if (!token) return null;
  const binding = await prisma.tableBinding.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { table: true, branch: true },
  });
  if (!binding || binding.tenantId !== tenantId || binding.revokedAt || binding.expiresAt < new Date()) return null;
  if (binding.branch.archived || binding.branch.tenantId !== tenantId || binding.table.tenantId !== tenantId || binding.table.branchId !== binding.branchId) return null;
  if (!binding.table.active || binding.table.status === "out_of_service") return null;
  if (binding.table.bindingEpoch !== binding.bindingEpoch || binding.table.qrVersion !== binding.qrVersion) return null;
  return binding;
}

export async function readDeviceKey() {
  const jar = await cookies();
  return jar.get(DEVICE_COOKIE)?.value || null;
}

export async function ensureDeviceKey() {
  const jar = await cookies();
  const existing = jar.get(DEVICE_COOKIE)?.value;
  if (existing) return existing;
  const key = newToken(16);
  jar.set(DEVICE_COOKIE, key, { ...cookieBase, maxAge: 30 * 86400 });
  return key;
}

export async function readGrantSecret() {
  const jar = await cookies();
  return jar.get(GRANT_COOKIE)?.value || null;
}

export async function servingBranch(tenantId, binding) {
  if (binding?.branch) return binding.branch;
  return ensureDefaultBranch(tenantId);
}

export { cookieBase };
