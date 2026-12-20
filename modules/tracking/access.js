import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { hashToken, newToken } from "@/modules/shared/ids";
import { GRANT_COOKIE, cookieBase, readGrantSecret } from "@/modules/branches/context";

export async function issueGrant({ tenantId, orderId, purpose, hours = 24, secret }) {
  const token = secret || (await readGrantSecret()) || newToken(24);
  await prisma.orderGrant.create({
    data: {
      tenantId, orderId, purpose,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + hours * 3600_000),
    },
  });
  return token;
}

export async function issueOrderGrants({ tenantId, orderId, secret }) {
  const token = secret || (await readGrantSecret()) || newToken(24);
  await issueGrant({ tenantId, orderId, purpose: "track", hours: 24, secret: token });
  await issueGrant({ tenantId, orderId, purpose: "receipt", hours: 24 * 14, secret: token });
  await issueGrant({ tenantId, orderId, purpose: "feedback", hours: 24 * 7, secret: token });
  return token;
}

export async function authorizeOrder({ tenantId, orderId, userId, purpose = "track" }) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, tenantId },
    include: { items: true, branch: true },
  });
  if (!order) return null;
  if (userId && order.userId === userId) return order;
  const secret = await readGrantSecret();
  if (!secret) return null;
  const grant = await prisma.orderGrant.findFirst({
    where: {
      tenantId, orderId, purpose, tokenHash: hashToken(secret),
      revokedAt: null, expiresAt: { gt: new Date() },
    },
  });
  return grant ? order : null;
}

export function grantCookie(secret, maxAge = 86400 * 14) {
  return {
    name: GRANT_COOKIE,
    value: secret,
    options: { ...cookieBase, maxAge },
  };
}

export async function persistGrantCookie(secret) {
  const jar = await cookies();
  const cookie = grantCookie(secret);
  jar.set(cookie.name, cookie.value, cookie.options);
}
