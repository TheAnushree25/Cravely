import { requirePlatform } from "@/modules/access/guard";
import { changeLead, leadOf } from "@/modules/platform/leads";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req, { id }) => {
  const { person } = await requirePlatform("leads");
  return leadOf(person, id);
});

// One change at a time: { change: "assign" | "stage" | "next", version, … }
export const PATCH = api(async (req, { id }) => {
  const { person } = await requirePlatform("leads", true);
  return changeLead(person, id, await readJson(req));
});
