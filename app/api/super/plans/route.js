import { requirePlatform } from "@/modules/access/guard";
import { listPlans } from "@/modules/platform/plans";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  await requirePlatform("plans");
  return { plans: await listPlans() };
});
