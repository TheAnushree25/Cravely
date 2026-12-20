import { requireStaff } from "@/modules/access/guard";
import { cafeList, cafeOpen } from "@/modules/platform/support";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => cafeList(await requireStaff("support"), Object.fromEntries(query(req))));

export const POST = api(async (req) => {
  const gate = await requireStaff("support");
  return cafeOpen(gate, await readJson(req));
});
