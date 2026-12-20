import { requireStaff } from "@/modules/access/guard";
import { createItem } from "@/modules/menu/items";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => createItem(await requireStaff("menu.write"), await readJson(req)));
