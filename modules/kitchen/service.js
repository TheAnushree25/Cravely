import { prisma } from "@/lib/db";
import { branchWhere, inScope } from "@/modules/access/guard";
import { can } from "@/modules/access/rules";
import { logActivity } from "@/modules/activity/service";
import { cancelOrder } from "@/modules/orders/reverse";
import { canTransition } from "@/modules/orders/transitions";
import { AppError, notFound, text } from "@/modules/shared/errors";
import { bumpRev } from "@/modules/shared/live";
import { projectQueue } from "./eta";

const STEPS = { preparing: "preparingAt", ready: "readyAt", completed: "completedAt" };

async function moveOn(tx, order, to, { actorId = null, now = new Date() } = {}) {
  const won = await tx.order.updateMany({
    where: { id: order.id, version: order.version, status: order.status },
    data: { status: to, [STEPS[to]]: now, version: { increment: 1 }, ...(to === "ready" ? { etaOverrideUntil: null } : {}) },
  });
  if (!won.count) throw new AppError("This ticket just changed. Take another look.", 409);
  const fresh = await tx.order.findUnique({ where: { id: order.id } });
  await tx.orderEvent.create({ data: {
    orderId: order.id, version: fresh.version, tenantId: order.tenantId, branchId: order.branchId, type: to, actorId, publicPayload: JSON.stringify({ status: to }),
  } });
  return fresh;
}

// The next step of a ticket, or its early end with a reason.
export async function advanceOrder({ gate, orderId, to, expectedVersion, reason }) {
  const order = await prisma.order.findFirst({ where: { id: orderId, tenantId: gate.tenantId } });
  if (!order || !inScope(gate, order.branchId)) throw notFound("That order");
  if (expectedVersion && order.version !== expectedVersion) throw new AppError("This ticket just changed. Take another look.", 409, { version: order.version });
  if (!canTransition(order.status, to, { paid: order.paymentStatus === "paid", role: gate.staff.role })) {
    throw new AppError(order.paymentStatus !== "paid" && to !== "cancelled" ? "This order isn't paid yet." : "That step isn't possible any more.", 409, { status: order.status });
  }
  const why = text(reason, 160);
  if (to === "cancelled") {
    if (!can(gate.staff.role, "orders.cancel")) throw new AppError("A manager has to cancel an order.", 403);
    if (order.source === "pos") throw new AppError("This is a bill from the till. Void it there, so the cash and the bill numbers stay right.", 409, { code: "POS_BILL" });
    if (!why) throw new AppError("Say why the order is cancelled. The guest may ask.");
  }
  return prisma.$transaction(async (tx) => {
    if (order.branchId) await bumpRev(tx, order.branchId);
    const fresh = to === "cancelled" ? await cancelOrder(tx, order, { actorId: gate.staff.id, reason: why }) : await moveOn(tx, order, to, { actorId: gate.staff.id });
    if (order.branchId) await refreshBranchEta(tx, order.branchId);
    if (to === "cancelled") await logActivity({ tx, gate, branchId: order.branchId, action: "order.cancel", target: order.orderNo || order.id, meta: { reason: why, total: order.total } });
    return fresh;
  }, { timeout: 15_000 });
}

// Tickets the kitchen forgot to close would count as work in front of every new guest, so
// they are closed after half a day.
export async function closeOldTickets({ db = prisma, now = new Date(), hours = 12 } = {}) {
  const before = { lt: new Date(now.getTime() - hours * 3_600_000) };
  const old = await db.order.findMany({
    where: { paymentStatus: "paid", status: { in: ["placed", "preparing", "ready"] }, OR: [{ paidAt: before }, { paidAt: null, createdAt: before }] }, take: 200,
  });
  let closed = 0;
  for (const order of old) {
    closed += await db.$transaction(async (tx) => {
      if (order.branchId) await bumpRev(tx, order.branchId);
      await moveOn(tx, order, "completed", { now });
      if (order.branchId) await refreshBranchEta(tx, order.branchId);
      return 1;
    }, { timeout: 15_000 }).catch(() => 0);
  }
  return closed ? `closed ${closed} old tickets` : undefined;
}

// Everything that isn't finished, in the order it came in.
export async function board(gate, branchId) {
  if (branchId && !inScope(gate, branchId)) throw notFound("That outlet");
  const orders = await prisma.order.findMany({
    where: { tenantId: gate.tenantId, ...branchWhere(gate, branchId), status: { in: ["placed", "preparing", "ready"] } },
    orderBy: { createdAt: "asc" }, take: 300,
    select: {
      id: true, orderNo: true, invoiceNo: true, tableLabel: true, fulfilment: true, source: true, createdAt: true, paidAt: true, preparingAt: true, readyAt: true, version: true,
      etaHighAt: true, total: true, payment: true, paymentMethod: true, status: true, paymentStatus: true, kitchenNote: true, userId: true, staffId: true,
      branch: { select: { name: true } }, user: { select: { name: true, role: true } },
      items: { select: { id: true, name: true, qty: true, size: true, milk: true, note: true } },
    },
  });
  const rows = orders.map(({ user, userId, staffId, ...o }) => ({ ...o, guest: user?.role === "customer" && userId !== staffId ? user.name || "" : "" }));
  const paid = (status) => rows.filter((o) => o.paymentStatus === "paid" && o.status === status);
  return { awaitingPayment: rows.filter((o) => o.paymentStatus !== "paid"), placed: paid("placed"), preparing: paid("preparing"), ready: paid("ready") };
}

// Call after locking the branch, in the same transaction as the state change.
export async function refreshBranchEta(tx, branchId) {
  const branch = await tx.branch.findUnique({ where: { id: branchId } });
  const orders = await tx.order.findMany({
    where: { branchId, paymentStatus: "paid", status: { in: ["placed", "preparing", "ready"] } },
    include: { items: { include: { item: { select: { prepMins: true } } } } },
    orderBy: [{ paidAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  const now = new Date();
  for (const { order, range } of projectQueue(orders, branch, now)) {
    if (range.source === "override" || (order.etaSource === range.source &&
        Math.abs(order.etaHighAt - range.etaHighAt) < 1000 &&
        Math.abs(order.etaLowAt - range.etaLowAt) < 1000)) continue;
    await tx.order.update({
      where: { id: order.id },
      data: {
        etaLowAt: range.etaLowAt, etaHighAt: range.etaHighAt, etaUpdatedAt: now,
        etaSource: range.source, promisedAt: order.promisedAt || range.etaHighAt,
      },
    });
  }
}
