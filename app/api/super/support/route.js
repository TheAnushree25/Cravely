import { requirePlatform } from "@/modules/access/guard";
import { openForCafe, queue } from "@/modules/platform/support";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const { person } = await requirePlatform("support");
  return queue(person, Object.fromEntries(query(req)));
});

export const POST = api(async (req) => {
  const { person } = await requirePlatform("support", true);
  return openForCafe(person, await readJson(req));
});
