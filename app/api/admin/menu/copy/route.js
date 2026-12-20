import { requireStaff } from "@/modules/access/guard";
import { suggestCopy } from "@/modules/menu/copy";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => suggestCopy(await requireStaff("menu.write"), await readJson(req)));
