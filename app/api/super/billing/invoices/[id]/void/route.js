import { requirePlatform } from "@/modules/access/guard";
import { voidInvoice } from "@/modules/platform/billing";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => {
  const { person } = await requirePlatform("billing", true);
  return voidInvoice(person, id, await readJson(req));
});
