import { requireStaff } from "@/modules/access/guard";
import { cafeSettings, saveCafeSettings } from "@/modules/branches/settings";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async () => cafeSettings(await requireStaff("settings")));

export const PUT = api(async (req) => saveCafeSettings(await requireStaff("settings"), await readJson(req)));
