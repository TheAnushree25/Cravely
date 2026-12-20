import { requireStaff } from "@/modules/access/guard";
import { removeCategory, renameCategory } from "@/modules/menu/categories";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const PATCH = api(async (req, { id }) => renameCategory(await requireStaff("menu.write"), id, await readJson(req)));
export const DELETE = api(async (_req, { id }) => removeCategory(await requireStaff("menu.write"), id));
