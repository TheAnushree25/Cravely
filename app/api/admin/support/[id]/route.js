import { requireStaff } from "@/modules/access/guard";
import { cafeConversation } from "@/modules/platform/support";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (_req, { id }) => cafeConversation(await requireStaff("support"), id));
