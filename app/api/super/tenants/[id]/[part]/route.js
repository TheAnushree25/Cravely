import { requirePlatform } from "@/modules/access/guard";
import { cafePart } from "@/modules/platform/cafes";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// One tab of a café: outlets, team, plan, support or activity. Each asks for its own right.
export const GET = api(async (req, { id, part }) => {
  const { person } = await requirePlatform("cafes");
  return cafePart(person, id, part, query(req).get("before"));
});
