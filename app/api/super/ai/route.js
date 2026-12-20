import { requirePlatform } from "@/modules/access/guard";
import { aiDefaults, testAi } from "@/modules/platform/settings";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// What a café without its own AI account uses.
export const GET = api(async () => { await requirePlatform("cafes"); return aiDefaults(); });

// Tries a café's account ({ tenantId, apiKey?, baseUrl?, model? }) or, without a café, the platform's.
export const POST = api(async (req) => {
  const body = await readJson(req);
  const { person } = await requirePlatform(body.tenantId ? "cafes" : "settings", true);
  return testAi(person, body);
});
