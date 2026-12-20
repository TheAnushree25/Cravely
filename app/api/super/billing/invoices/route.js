import { requirePlatform } from "@/modules/access/guard";
import { issueInvoice, listInvoices } from "@/modules/platform/billing";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await requirePlatform("billing");
  return listInvoices(Object.fromEntries(query(req)));
});

export const POST = api(async (req) => {
  const { person } = await requirePlatform("billing", true);
  return issueInvoice(person, await readJson(req));
});
