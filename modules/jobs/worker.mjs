import { deliverWhatsApp, waMode } from "../../lib/whatsapp-delivery.mjs";

async function notify(db, job, payload) {
  if (!payload.orderId || !job.tenantId) throw new Error("Missing order context");
  const order = await db.order.findFirst({
    where: { id: payload.orderId, tenantId: job.tenantId },
    include: { tenant: true, user: { select: { id: true, phone: true, name: true, waOptIn: true } } },
  });
  if (!order) throw new Error("Order unavailable");
  if (order.branchId) await db.branch.update({ where: { id: order.branchId }, data: { rev: { increment: 1 } } });
  // Legacy events already had synchronous customer delivery. Never resend them.
  const { user, tenant } = order;
  if (!payload.notifyBuyer || order.status === "cancelled" || order.paymentStatus !== "paid" ||
      !tenant.waTriggers || !user?.waOptIn || !user.phone) return;
  const id = "paid-" + order.id;
  const prior = await db.message.findUnique({ where: { id } });
  if (prior && ["sent", "demo"].includes(prior.status)) return;
  if (prior?.status === "queued") throw new Error("Check ambiguous delivery before retrying");
  const body = `Thank you for ordering from ${tenant.storeName || tenant.name}. Order ${order.orderNo || order.id.slice(-5)} · ₹${order.total} · ${order.tableLabel ? "Table " + order.tableLabel : "Pickup"}.`;
  if (tenant.waEnabled && waMode(tenant) === "demo") throw new Error("Messaging adapter is unavailable");
  if (prior) {
    const lock = await db.message.updateMany({ where: { id, status: "failed" }, data: { status: "queued" } });
    if (!lock.count) throw new Error("Delivery already claimed");
  } else {
    await db.message.create({ data: { id, status: "queued", tenantId: tenant.id, userId: user.id, kind: "trigger", to: user.phone, toName: user.name, body } });
  }
  const sent = await deliverWhatsApp(db, { tenant, to: user.phone, body, messageId: id, kind: "trigger" });
  if (sent.status === "failed") throw new Error("Delivery failed");
}

export async function dispatch(db, job) {
  if (job.type !== "order.notify") throw new Error("Unsupported job type");
  await notify(db, job, JSON.parse(job.payload));
}

// After this many tries (about four hours) a job is set aside for a person to look at.
export const MAX_ATTEMPTS = 9;

export async function workBatch(db, limit = 20) {
  let claimed = 0, completed = 0;
  for (let i = 0; i < limit; i++) {
    const now = new Date();
    const due = { completedAt: null, failedAt: null, nextRunAt: { lte: now }, OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] };
    const job = await db.outboxEvent.findFirst({ where: due, orderBy: { createdAt: "asc" } });
    if (!job) break;
    const leaseUntil = new Date(Date.now() + 30000);
    const lock = await db.outboxEvent.updateMany({
      where: { ...due, id: job.id, attempts: job.attempts },
      data: { leaseUntil, attempts: { increment: 1 } },
    });
    if (!lock.count) continue;
    claimed++;
    const where = { id: job.id, completedAt: null, leaseUntil, attempts: job.attempts + 1 };
    try {
      await dispatch(db, job);
      const saved = await db.outboxEvent.updateMany({ where, data: { completedAt: new Date(), leaseUntil: null, lastError: "" } });
      completed += saved.count;
    } catch (error) {
      const delay = Math.min(3600000, 15000 * 2 ** job.attempts);
      await db.outboxEvent.updateMany({ where, data: {
        lastError: String(error.message).slice(0, 300), leaseUntil: null, nextRunAt: new Date(Date.now() + delay),
        ...(job.attempts + 1 >= MAX_ATTEMPTS ? { failedAt: new Date() } : {}),
      } });
    }
  }
  return claimed ? { claimed, completed, failed: claimed - completed } : undefined;
}
