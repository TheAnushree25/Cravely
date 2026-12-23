import { isCron } from "@/lib/cron";
import { runDue } from "@/modules/jobs/schedule";
import { AppError } from "@/modules/shared/errors";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const tick = api(async (req) => {
  if (!isCron(req)) throw new AppError("Not found.", 404);
  return { ran: await runDue() };
});

export const GET = tick;
export const POST = tick;
