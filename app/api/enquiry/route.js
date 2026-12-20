import { clientIp, sharedLimit } from "@/lib/rateLimit";
import { receiveEnquiry } from "@/modules/platform/leads";
import { AppError } from "@/modules/shared/errors";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The form on our website. Anyone can send it, so one address only gets a few tries an hour.
export const POST = api(async (req) => {
  if (!(await sharedLimit(`enquiry:${clientIp(req)}`, { limit: 5, windowMs: 3_600_000 })).ok) {
    throw new AppError("You've sent a few enquiries already. Please try again in an hour, or call us.", 429);
  }
  const body = await readJson(req);
  // Only programs fill in the field that people can't see. They get a normal answer.
  if (!body.website) await receiveEnquiry(body);
});
