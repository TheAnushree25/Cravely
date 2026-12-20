import { requireStaff } from "@/modules/access/guard";
import { saveReward } from "@/modules/loyalty/service";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => saveReward(await requireStaff("loyalty"), null, await readJson(req)));
