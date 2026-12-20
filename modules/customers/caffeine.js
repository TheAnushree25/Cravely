import { prisma } from "@/lib/db";
import { CAFFEINE_DAILY_LIMIT } from "@/lib/foodIntel";
import { dayRange, todayIst } from "@/modules/shared/time";

// Adds up what was in the drinks when they were ordered. Orders from before we kept that
// number have none, so the total then is only "at least" so much.
export function sumCaffeine(lines) {
  let mg = 0, partial = false;
  for (const l of lines) {
    if (l.caffeine == null) partial = true;
    else mg += l.caffeine * l.qty;
  }
  return { mg, partial, limit: CAFFEINE_DAILY_LIMIT };
}

// Today is the day in India, and an order counts on the day it was paid.
export async function caffeineToday({ tenantId, userId, now = new Date() }) {
  const { from, to } = dayRange(todayIst(now));
  const day = { gte: from, lt: to };
  const lines = await prisma.orderItem.findMany({
    where: { order: {
      tenantId, userId, paymentStatus: "paid", status: { not: "cancelled" }, voidedAt: null,
      OR: [{ paidAt: day }, { paidAt: null, createdAt: day }],
    } },
    select: { caffeine: true, qty: true },
  });
  return sumCaffeine(lines);
}

export function caffeineText({ mg, partial, limit }) {
  if (!mg && !partial) return null;
  if (!mg) return { amount: "Not known", note: "The café hasn't listed the caffeine in today's drinks." };
  return {
    amount: `${partial ? "At least " : ""}${mg} mg`,
    note: mg > limit ? `That is over the ${limit} mg a day usually suggested for adults.` : `Adults are usually advised to stay under ${limit} mg a day.`,
  };
}
