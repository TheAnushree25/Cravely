import { prisma } from "@/lib/db";
import { requirePlatform } from "@/modules/access/guard";
import { cancelSubscription, changeTerms, extendTrial, restartSubscription, startPaying, startSubscription, subscriptionOf } from "@/modules/platform/subscriptions";
import { AppError } from "@/modules/shared/errors";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

const start = async (person, tenantId, { planCode, cycle, trialDays }) => {
  const sub = await prisma.$transaction((tx) => startSubscription(tx, { tenantId, planCode, cycle, trialDays, person }));
  return { version: sub.version, status: sub.status };
};
const STEPS = { start, change: changeTerms, activate: startPaying, trial: extendTrial, cancel: cancelSubscription, restart: restartSubscription };

export const GET = api(async (req, { tenantId }) => {
  await requirePlatform("billing");
  return subscriptionOf(tenantId);
});

export const POST = api(async (req, { tenantId }) => {
  const { person } = await requirePlatform("billing", true);
  const body = await readJson(req);
  if (!Object.hasOwn(STEPS, String(body.step))) throw new AppError("Choose what to do.");
  return STEPS[body.step](person, tenantId, body);
});
