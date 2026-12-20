import { getCurrentTenant } from "@/lib/tenant";
import { requestOtp } from "@/lib/otp";
import { clientIp } from "@/lib/rateLimit";
import { assertSameOrigin } from "@/modules/access/origin";
import { AppError } from "@/modules/shared/errors";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// Step 1 of signing in with a phone: send a six-digit code. This address sits under
// /api/auth, which the same-site check in middleware.js leaves to NextAuth, so it is
// checked here.
export const POST = api(async (req) => {
  assertSameOrigin(req);
  const tenant = await getCurrentTenant();
  if (!tenant) throw new AppError("This café is unavailable right now.", 403);
  const body = await readJson(req);
  const out = await requestOtp({ tenant, phone: body.phone, ip: clientIp(req) });
  if (out.error) throw new AppError(out.error, out.status);
  return out;
});
