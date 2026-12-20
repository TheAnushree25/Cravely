import { NextResponse } from "next/server";
import { clientIp, sharedLimit } from "@/lib/rateLimit";
import { getCurrentTenant } from "@/lib/tenant";
import { redeemCode } from "@/modules/access/codes";
import { readGrantSecret } from "@/modules/branches/context";
import { AppError } from "@/modules/shared/errors";
import { api, readJson } from "@/modules/shared/http";
import { grantCookie, issueGrant } from "@/modules/tracking/access";
import { recentOrderFor } from "@/modules/tracking/find";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => {
  const tenant = await getCurrentTenant();
  if (!tenant) throw new AppError("Not found.", 404);
  const body = await readJson(req);
  if (!(await sharedLimit(`lookupv:${clientIp(req)}`, { limit: 60, windowMs: 600_000 })).ok) throw new AppError("Too many tries. Please wait a few minutes.", 429);
  if (!/^\d{6}$/.test(String(body.code ?? "").trim())) throw new AppError("Enter the six-digit code.");
  const code = await redeemCode(body.challengeId, body.code, { tenantId: tenant.id, purpose: "track" });
  if (!code) throw new AppError("That code is not valid. Check it, or ask for a new one.");
  const order = await recentOrderFor({ tenantId: tenant.id, phone: code.phone, orderNo: code.orderNo });
  if (!order) throw new AppError("There's no order from the last 7 days for that number.", 404);

  const secret = await issueGrant({ tenantId: tenant.id, orderId: order.id, purpose: "track", secret: await readGrantSecret() });
  const cookie = grantCookie(secret);
  const res = NextResponse.json({ orderId: order.id });
  res.cookies.set(cookie.name, cookie.value, cookie.options);
  return res;
});
