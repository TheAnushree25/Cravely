import { requireStaff } from "@/modules/access/guard";
import { removeReward, saveReward } from "@/modules/loyalty/service";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const PATCH = api(async (req, { id }) => saveReward(await requireStaff("loyalty"), id, await readJson(req)));

export const DELETE = api(async (req, { id }) => removeReward(await requireStaff("loyalty"), id, query(req).get("rev")));
