import { getHostTenant } from "@/lib/tenant";
import { requireStaff } from "@/modules/access/guard";
import { searchCafe } from "@/modules/search/cafe";
import { AppError } from "@/modules/shared/errors";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const gate = await requireStaff("search");
  const [q, ...more] = query(req).getAll("q");
  if (more.length) throw new AppError("Search for one thing at a time.");
  return searchCafe(gate, q, { pos: (await getHostTenant()).posEnabled });
});
