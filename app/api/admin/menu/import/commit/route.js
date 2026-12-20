import { requireStaff } from "@/modules/access/guard";
import { commitPreview } from "@/modules/menu/import";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => commitPreview(await requireStaff("menu.write"), await readJson(req)));
