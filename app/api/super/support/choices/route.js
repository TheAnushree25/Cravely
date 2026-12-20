import { requirePlatform } from "@/modules/access/guard";
import { choices } from "@/modules/platform/support";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The cafés to write to, and who may look after a conversation.
export const GET = api(async () => {
  await requirePlatform("support");
  return choices();
});
