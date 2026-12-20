import { api, readJson } from "@/modules/shared/http";
import { AppError } from "@/modules/shared/errors";
import { assertSameOrigin } from "@/modules/access/origin";
import { currentDiner } from "@/modules/access/guard";
import { caffeineToday } from "@/modules/customers/caffeine";
import { publicProfile, saveProfile, tierOf } from "@/modules/customers/profile";
import { getCurrentTenant } from "@/lib/tenant";

export const dynamic = "force-dynamic";

async function signedIn() {
  const tenant = await getCurrentTenant();
  const diner = tenant && (await currentDiner(tenant.id));
  if (!diner) throw new AppError("Please sign in.", 401);
  return { tenant, diner };
}

export const GET = api(async () => {
  const { tenant, diner } = await signedIn();
  return {
    ...publicProfile(diner),
    tier: tierOf(diner.points, tenant),
    caffeine: await caffeineToday({ tenantId: tenant.id, userId: diner.id }),
  };
});

export const PATCH = api(async (req) => {
  assertSameOrigin(req);
  const { tenant, diner } = await signedIn();
  return saveProfile({ tenantId: tenant.id, userId: diner.id, body: await readJson(req) });
});
