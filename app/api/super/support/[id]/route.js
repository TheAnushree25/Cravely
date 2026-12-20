import { requirePlatform } from "@/modules/access/guard";
import { conversation } from "@/modules/platform/support";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (_req, { id }) => {
  await requirePlatform("support");
  return conversation(id);
});
