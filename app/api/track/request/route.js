import { randomInt } from "node:crypto";
import { normalizePhone } from "@/lib/otp";
import { clientIp, sharedLimit } from "@/lib/rateLimit";
import { codesOnScreen, sendText, smsAllowed, smsReady, textBudget } from "@/lib/sms";
import { getCurrentTenant } from "@/lib/tenant";
import { createCode, dropCode } from "@/modules/access/codes";
import { AppError, text } from "@/modules/shared/errors";
import { api, readJson } from "@/modules/shared/http";
import { recentOrderFor } from "@/modules/tracking/find";

export const dynamic = "force-dynamic";

const MINUTES = 10;
const ASK_COUNTER = "Text codes aren't available right now. Please ask at the counter.";

// "I lost my tracking link": a code goes to the number the order was placed with. The
// answer is the same whether or not that number has an order here, so the page can't be
// used to find out who has been to the café.
export const POST = api(async (req) => {
  const tenant = await getCurrentTenant();
  if (!tenant) throw new AppError("Not found.", 404);
  const body = await readJson(req);
  const phone = normalizePhone(body.phone);
  if (!phone || !smsAllowed(phone)) throw new AppError("Enter the mobile number you used to order.");
  const shown = codesOnScreen();
  if (!shown && !smsReady()) throw new AppError(ASK_COUNTER, 503);

  const [place, person] = await Promise.all([
    sharedLimit(`lookup:${clientIp(req)}`, { limit: 40, windowMs: 600_000 }),
    sharedLimit(`lookup:${tenant.id}:${phone}`, { limit: 3, windowMs: 600_000 }),
  ]);
  if (!place.ok || !person.ok) throw new AppError("Please wait a few minutes before asking for another code.", 429);

  const orderNo = text(body.orderNo, 60);
  const order = await recentOrderFor({ tenantId: tenant.id, phone, orderNo });
  const { id, code } = await createCode({ tenantId: tenant.id, phone, purpose: "track", orderNo, minutes: MINUTES });
  if (shown) return { challengeId: id, demoCode: code };

  if (!order) {
    await new Promise((done) => setTimeout(done, randomInt(350, 900))); // about as long as sending a text takes
    return { challengeId: id };
  }
  const sent = (await textBudget(tenant.id)) && (await sendText(phone, `${code} is your ${tenant.name} order code. It works for ${MINUTES} minutes.`));
  if (!sent) {
    await dropCode(id);
    throw new AppError(ASK_COUNTER, 503);
  }
  return { challengeId: id };
});
