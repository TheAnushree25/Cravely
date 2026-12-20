import { requireStaff } from "@/modules/access/guard";
import { decideShare, listShares } from "@/modules/marketing/shares";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => listShares(await requireStaff("marketing"), Object.fromEntries(query(req))));

export const PATCH = api(async (req) => decideShare(await requireStaff("marketing"), await readJson(req)));
