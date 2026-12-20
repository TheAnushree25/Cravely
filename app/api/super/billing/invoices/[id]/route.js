import { requirePlatform } from "@/modules/access/guard";
import { invoiceOf } from "@/modules/platform/billing";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req, { id }) => {
  await requirePlatform("billing");
  return invoiceOf(id);
});
