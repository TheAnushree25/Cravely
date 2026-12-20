import { requireStaff } from "@/modules/access/guard";
import { outletDetail } from "@/modules/branches/queries";
import { updateBranch } from "@/modules/branches/service";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (_req, { id }) => outletDetail(await requireStaff("branch.view"), id));

export const PATCH = api(async (req, { id }) => updateBranch(await requireStaff("branch.run"), id, await readJson(req)));
