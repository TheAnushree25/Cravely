import { clientIp } from "@/lib/rateLimit";
import { requireServingTenant } from "@/lib/tenant";
import { checkOffer } from "@/modules/marketing/offers";
import { AppError } from "@/modules/shared/errors";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => {
  const { code } = await readJson(req);
  const cafe = await requireServingTenant().catch((e) => { throw e.status === 404 ? new AppError(e.message, 404) : e; });
  return checkOffer({ tenantId: cafe.id, ip: clientIp(req), code });
});
