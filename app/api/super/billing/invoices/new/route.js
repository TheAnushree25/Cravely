import { requirePlatform } from "@/modules/access/guard";
import { nextInvoices } from "@/modules/platform/billing";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// Who can be billed next, for which days and how much.
export const GET = api(async () => {
  await requirePlatform("billing", true);
  return nextInvoices();
});
