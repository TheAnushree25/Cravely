import { requirePlatform } from "@/modules/access/guard";
import { listPayments, recordPayment } from "@/modules/platform/billing";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await requirePlatform("billing");
  return listPayments(Object.fromEntries(query(req)));
});

export const POST = api(async (req) => {
  const { person } = await requirePlatform("billing", true);
  return recordPayment(person, await readJson(req));
});
