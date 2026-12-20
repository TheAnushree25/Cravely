import { requireStaff } from "@/modules/access/guard";
import { listItems } from "@/modules/menu/items";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// One page of the menu for its owner. Filters: q, category, show (live, hidden, out), veg (yes, no), branchId, page.
export const GET = api(async (req) => listItems(await requireStaff("menu.write"), Object.fromEntries(query(req))));
