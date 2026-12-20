import { requirePlatform } from "@/modules/access/guard";
import { addLead, leadBoard } from "@/modules/platform/leads";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const { person } = await requirePlatform("leads");
  return leadBoard(person, Object.fromEntries(query(req)));
});

export const POST = api(async (req) => {
  const { person } = await requirePlatform("leads", true);
  return addLead(person, await readJson(req));
});
