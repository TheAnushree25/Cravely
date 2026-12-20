import { requirePlatform } from "@/modules/access/guard";
import { probe, settleMessage } from "@/modules/platform/health";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// Tries a failed message again or drops it: { id, act: "retry" | "drop" }. The checks run once
// more, so the page doesn't go on about it.
export const POST = api(async (req) => {
  const { person } = await requirePlatform("health", true);
  const { id, act } = await readJson(req);
  await settleMessage(person, id, act);
  await probe();
});
