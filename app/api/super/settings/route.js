import { requirePlatform } from "@/modules/access/guard";
import { saveSettings, settingsPage } from "@/modules/platform/settings";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async () => { await requirePlatform("settings"); return settingsPage(); });

// { group: "invoice" | "newCafe" | "ai" | "support", rev, fields }
export const POST = api(async (req) => {
  const { person } = await requirePlatform("settings", true);
  return saveSettings(person, await readJson(req));
});
