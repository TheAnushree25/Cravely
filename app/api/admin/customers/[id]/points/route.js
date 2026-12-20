import { requireStaff } from "@/modules/access/guard";
import { adjustPoints } from "@/modules/customers/points";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => adjustPoints(await requireStaff("customers.points"), id, await readJson(req)));
