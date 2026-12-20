import { requireStaff } from "@/modules/access/guard";
import { addCategory, orderCategories } from "@/modules/menu/categories";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => addCategory(await requireStaff("menu.write"), await readJson(req)));

// { order: [ids] }: the categories the way guests will see them.
export const PATCH = api(async (req) => orderCategories(await requireStaff("menu.write"), await readJson(req)));
