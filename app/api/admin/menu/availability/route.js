import { requireStaff } from "@/modules/access/guard";
import { availabilityBoard, setAvailability } from "@/modules/menu/availability";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// Everybody on the team may mark something sold out. The service decides who may do more.
export const GET = api(async (req) => availabilityBoard(await requireStaff("menu.availability.off"), query(req).get("branchId")));
export const PATCH = api(async (req) => setAvailability(await requireStaff("menu.availability.off"), await readJson(req)));
