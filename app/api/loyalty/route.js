import { requireStaff } from "@/modules/access/guard";
import { loyaltySettings, saveLoyalty } from "@/modules/loyalty/service";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async () => loyaltySettings(await requireStaff("loyalty")));

export const PUT = api(async (req) => saveLoyalty(await requireStaff("loyalty"), await readJson(req)));
