import { requireStaff } from "@/modules/access/guard";
import { sendTest } from "@/modules/marketing/whatsapp";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async () => sendTest(await requireStaff("marketing")));
