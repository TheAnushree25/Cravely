import { requireStaff } from "@/modules/access/guard";
import { archiveBranch, restoreBranch } from "@/modules/branches/service";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (_req, { id }) => archiveBranch(await requireStaff("branch.create"), id));

export const DELETE = api(async (_req, { id }) => restoreBranch(await requireStaff("branch.create"), id));
