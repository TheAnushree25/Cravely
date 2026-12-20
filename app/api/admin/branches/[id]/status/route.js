import { requireStaff } from "@/modules/access/guard";
import { setBranchStatus } from "@/modules/branches/service";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => setBranchStatus(await requireStaff("branch.run"), id, await readJson(req)));
