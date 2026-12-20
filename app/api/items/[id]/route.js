import { requireStaff } from "@/modules/access/guard";
import { getItem, removeItem, updateItem } from "@/modules/menu/items";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (_req, { id }) => getItem(await requireStaff("menu.write"), id));
export const PUT = api(async (req, { id }) => updateItem(await requireStaff("menu.write"), id, await readJson(req)));
export const DELETE = api(async (_req, { id }) => removeItem(await requireStaff("menu.write"), id));
