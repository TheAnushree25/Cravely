import { requireStaff } from "@/modules/access/guard";
import { feedbackPage } from "@/modules/feedback/service";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => feedbackPage(await requireStaff("feedback.view"), Object.fromEntries(query(req))));
