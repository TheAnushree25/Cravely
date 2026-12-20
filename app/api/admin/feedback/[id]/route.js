import { requireStaff } from "@/modules/access/guard";
import { reply } from "@/modules/feedback/service";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => reply(await requireStaff("feedback.reply"), id, await readJson(req)));
