import { requireStaff } from "@/modules/access/guard";
import { composePage, sentCampaigns, startCampaign } from "@/modules/marketing/campaigns";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const gate = await requireStaff("marketing"), q = query(req);
  return q.get("view") === "sent" ? sentCampaigns(gate, { cursor: q.get("cursor") }) : composePage(gate);
});

export const POST = api(async (req) => startCampaign(await requireStaff("marketing"), await readJson(req)));
