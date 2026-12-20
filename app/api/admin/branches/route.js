import { requireStaff } from "@/modules/access/guard";
import { listBranches } from "@/modules/branches/queries";
import { createBranch } from "@/modules/branches/service";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => listBranches(await requireStaff("branch.view"), { archived: query(req).get("archived") === "1" }));

export const POST = api(async (req) => createBranch(await requireStaff("branch.create"), await readJson(req)));
