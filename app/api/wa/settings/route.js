import { requireStaff } from "@/modules/access/guard";
import { saveWhatsapp, whatsappSettings } from "@/modules/marketing/whatsapp";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async () => whatsappSettings(await requireStaff("marketing")));

export const PATCH = api(async (req) => saveWhatsapp(await requireStaff("marketing"), await readJson(req)));
