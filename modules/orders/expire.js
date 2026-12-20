import { prisma } from "@/lib/db";
import { checkGateway } from "@/modules/payments/service";
import { settleOrder } from "@/modules/payments/settlement";
import { bumpRev } from "@/modules/shared/live";
import { cancelOrder } from "./reverse";

const MIN = 60_000;
export const PATIENCE = { online: 30 * MIN, counter: 6 * 60 * MIN };

// Orders nobody paid for give their stock and points back. Where an online payment was
// started the gateway is asked first; while it can't answer, such an order simply waits.
export async function expireUnpaidOrders({ db = prisma, now = new Date(), limit = 40 } = {}) {
  const stale = (payment, ms) => db.order.findMany({
    where: { paymentStatus: "pending", status: "placed", payment, createdAt: { lt: new Date(now.getTime() - ms) } }, orderBy: { createdAt: "asc" }, take: limit,
  });
  const orders = [...await stale("online", PATIENCE.online), ...await stale({ not: "online" }, PATIENCE.counter)];
  const done = { cancelled: 0, paid: 0, failed: 0 };
  let unreachable = false;
  for (const order of orders) {
    try {
      if (order.total === 0) { await settleOrder({ orderId: order.id, eventId: `free:${order.id}` }); done.paid++; continue; }
      if (order.payment === "online" || order.razorpayOrderId) {
        if (unreachable) { done.failed++; continue; }
        const paid = await checkGateway(order).catch((e) => { unreachable = true; throw e; });
        if (paid) { done.paid++; continue; }
      }
      await db.$transaction(async (tx) => {
        await bumpRev(tx, order.branchId);
        await cancelOrder(tx, order, { reason: "Not paid in time", now });
      }, { timeout: 15_000 });
      done.cancelled++;
    } catch (e) {
      // It changed this very second, or the gateway is away: the next run looks again.
      console.warn(`[jobs] unpaid order ${order.id}: ${e.message}`);
      done.failed++;
    }
  }
  return orders.length ? done : undefined;
}
