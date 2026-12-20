import { cookies } from "next/headers";
import { api, readJson } from "@/modules/shared/http";
import { getCurrentTenant } from "@/lib/tenant";
import { readBinding, readGrantSecret, TABLE_COOKIE, DEVICE_COOKIE, GRANT_COOKIE } from "@/modules/branches/context";
import { prisma } from "@/lib/db";
import { hashToken, newToken } from "@/modules/shared/ids";
import { bindDevice, publicBinding } from "@/modules/tables/binding";
import { assertSameOrigin } from "@/modules/access/origin";
import { AppError } from "@/modules/shared/errors";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  const tenant = await getCurrentTenant();
  if (!tenant) throw new AppError("This café is not available.", 404);
  const binding = await readBinding(tenant.id);
  if (!binding) return null;
  const secret = await readGrantSecret();
  const grants = secret ? await prisma.orderGrant.findMany({
    where: { tenantId: tenant.id, tokenHash: hashToken(secret), purpose: "track", revokedAt: null, expiresAt: { gt: new Date() } },
    select: { orderId: true },
  }) : [];
  const orders = grants.length ? await prisma.order.findMany({
    where: { tenantId: tenant.id, id: { in: grants.map(g => g.orderId) }, tableId: binding.tableId, createdAt: { gte: binding.createdAt } },
    orderBy: { createdAt: "desc" }, take: 15,
    select: { id: true, orderNo: true, status: true, paymentStatus: true, total: true },
  }) : [];
  return { ...publicBinding(binding, tenant), orders };
});

export const POST = api(async (req) => {
  assertSameOrigin(req);
  const tenant = await getCurrentTenant();
  if (!tenant) throw new AppError("This café is not available.", 404);
  const body = await readJson(req);
  const current = await readBinding(tenant.id);
  const { token, binding } = await bindDevice({
    tenant,
    code: body.code,
    tableId: body.tableId,
    switchChoice: body.switchChoice,
    expectedBindingId: body.expectedBindingId,
    expectedContextVersion: body.expectedContextVersion,
    current,
  });
  const jar = await cookies();
  if (token) jar.set(TABLE_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 3 * 3600 });
  if (!jar.get(DEVICE_COOKIE)?.value) {
    jar.set(DEVICE_COOKIE, newToken(16), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 30 * 86400 });
  }
  return publicBinding(binding, tenant);
});

export const DELETE = api(async (req) => {
  assertSameOrigin(req);
  const tenant = await getCurrentTenant();
  const current = tenant ? await readBinding(tenant.id) : null;
  const body = (await req.json().catch(() => null)) || {};
  if (current) {
    if (body.tableId && current.tableId !== body.tableId) throw new AppError("This table changed. Reload and try again.", 409);
    await prisma.tableBinding.update({ where: { id: current.id }, data: { revokedAt: new Date() } });
  }
  const jar = await cookies();
  if (body.signOut && tenant) {
    const secret = await readGrantSecret();
    if (secret) await prisma.orderGrant.updateMany({
      where: { tenantId: tenant.id, tokenHash: hashToken(secret), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    for (const name of [GRANT_COOKIE, DEVICE_COOKIE]) jar.set(name, "", { httpOnly: true, path: "/", maxAge: 0 });
  }
  jar.set(TABLE_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return { ok: true };
});
