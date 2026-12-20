import { requirePlatform } from "@/modules/access/guard";
import { listCafes } from "@/modules/platform/cafes";
import { provisionCafe } from "@/modules/platform/provisioning";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const { person } = await requirePlatform("cafes");
  return listCafes(person, Object.fromEntries(query(req)));
});

export const POST = api(async (req) => {
  const { person } = await requirePlatform("cafes", true);
  return provisionCafe(person, await readJson(req), req.headers.get("host"));
});
