import { requireStaff } from "@/modules/access/guard";
import { removeBanner, updateBanner } from "@/modules/menu/banners";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const PATCH = api(async (req, { id }) => updateBanner(await requireStaff("marketing"), id, await readJson(req)));
export const DELETE = api(async (_req, { id }) => removeBanner(await requireStaff("marketing"), id));
