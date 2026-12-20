import { api, readJson } from "@/modules/shared/http";
import { AppError, text } from "@/modules/shared/errors";
import { assertSameOrigin } from "@/modules/access/origin";
import { readBinding, servingBranch } from "@/modules/branches/context";
import { askGuide } from "@/modules/menu/recommendations";
import { MESSAGE_MAX } from "@/lib/ai";
import { clientIp, sharedLimit } from "@/lib/rateLimit";
import { getCurrentTenant } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const TEN_MINUTES = 600_000, HOUR = 3_600_000;

// One question of the conversation. Each address gets 20 in ten minutes. The café's provider
// is asked at most 300 times an hour; after that our own rules answer, which cost nothing.
export const POST = api(async (req) => {
  assertSameOrigin(req);
  const tenant = await getCurrentTenant();
  if (!tenant) throw new AppError("This café is not available.", 404);
  if (!tenant.aiAssistant) throw new AppError("The menu guide is switched off at this café.", 403, { code: "GUIDE_OFF" });

  const body = await readJson(req);
  const asked = text(body.query, MESSAGE_MAX + 1);
  if (!asked) throw new AppError("Type what you feel like having.");
  if (asked.length > MESSAGE_MAX) throw new AppError(`Keep your question under ${MESSAGE_MAX} characters.`);
  const history = (Array.isArray(body.history) ? body.history : []).slice(-6)
    .map((h) => ({ from: h?.from === "me" ? "me" : "guide", text: text(h?.text, MESSAGE_MAX) })).filter((h) => h.text);

  const mine = await sharedLimit(`guide:${tenant.id}:${clientIp(req)}`, { limit: 20, windowMs: TEN_MINUTES });
  if (!mine.ok) throw new AppError("That was a lot of questions. Try again in a few minutes, or ask the team.", 429);
  const cafe = await sharedLimit(`guide:${tenant.id}`, { limit: 300, windowMs: HOUR });

  const branch = await servingBranch(tenant.id, await readBinding(tenant.id));
  return askGuide({ tenant, branch, query: asked, history, useModel: cafe.ok });
});
