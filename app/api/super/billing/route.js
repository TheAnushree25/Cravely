import { requirePlatform } from "@/modules/access/guard";
import { owedToUs } from "@/modules/platform/billing";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  await requirePlatform("billing");
  return owedToUs();
});
