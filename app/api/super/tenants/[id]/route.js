import { requirePlatform } from "@/modules/access/guard";
import { cafeOverview, editDetails, saveSwitches } from "@/modules/platform/cafes";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req, { id }) => {
  const { person } = await requirePlatform("cafes");
  return cafeOverview(person, id, req.headers.get("host"));
});

// The details, or what is switched on.
export const PATCH = api(async (req, { id }) => {
  const { person } = await requirePlatform("cafes", true);
  const body = await readJson(req);
  return body.switches ? saveSwitches(person, id, body) : editDetails(person, id, body);
});
