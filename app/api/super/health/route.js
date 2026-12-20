import { sharedLimit } from "@/lib/rateLimit";
import { requirePlatform } from "@/modules/access/guard";
import { healthPage, probe } from "@/modules/platform/health";
import { AppError } from "@/modules/shared/errors";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await requirePlatform("health");
  return healthPage({ page: query(req).get("page") });
});

// "Check now"
export const POST = api(async () => {
  await requirePlatform("health", true);
  if (!(await sharedLimit("health:now", { limit: 6, windowMs: 60_000 })).ok) throw new AppError("It was checked a moment ago. Try again in a minute.", 429);
  await probe();
});
