import { requireStaff } from "@/modules/access/guard";
import { suggestMessage } from "@/modules/marketing/copy";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => suggestMessage(await requireStaff("marketing"), await readJson(req)));
