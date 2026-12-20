import { AppError } from "@/modules/shared/errors";

// The one way an order ends early: staff cancel it, or nobody paid for it. Money that was
// already paid goes on the refund list.
export async function cancelOrder(tx, order, { actorId = null, reason, now = new Date() }) {
  const owed = order.paymentStatus === "paid" && order.total > 0;
  const won = await tx.order.updateMany({
    where: { id: order.id, version: order.version, status: order.status, paymentStatus: order.paymentStatus },
    data: { status: "cancelled", cancelledAt: now, cancelReason: reason, version: { increment: 1 }, ...(owed ? { refundState: "due" } : {}) },
  });
  if (!won.count) throw new AppError("This order just changed. Take another look.", 409);
  const fresh = await tx.order.findUnique({ where: { id: order.id } });
  await tx.orderEvent.create({ data: {
    orderId: order.id, version: fresh.version, tenantId: order.tenantId, branchId: order.branchId, type: "cancelled", actorId,
    publicPayload: JSON.stringify({ status: "cancelled" }),
  } });
  await reverseOrder(tx, order, { actorId });
  return fresh;
}

// Gives back everything an order took: stock, points spent on it and points it earned.
// Call it inside the transaction that cancels or voids the order, once the status change
// has been won, so it can only happen once.
export async function reverseOrder(tx, order, { actorId = null, reason = "cancelled" } = {}) {
  const entries = [];
  if (order.pointsRedeemed > 0) entries.push({ delta: order.pointsRedeemed, reason: `${reason}: points returned` });

  const earned = await tx.pointsEntry.aggregate({ where: { orderId: order.id, userId: order.userId, reason: "sale" }, _sum: { delta: true } });
  if (earned._sum.delta > 0) {
    // Some of them may be spent already. Nobody's balance goes below zero.
    const [row] = await tx.$queryRaw`SELECT "points" FROM "User" WHERE "id" = ${order.userId} FOR UPDATE`;
    const back = Math.min(earned._sum.delta, Math.max(0, Number(row?.points || 0) + order.pointsRedeemed));
    if (back > 0) entries.push({ delta: -back, reason: `${reason}: points taken back` });
  }
  for (const e of entries) {
    await tx.user.update({ where: { id: order.userId }, data: { points: { increment: e.delta } } });
    await tx.pointsEntry.create({ data: { tenantId: order.tenantId, userId: order.userId, orderId: order.id, actorId, ...e } });
  }

  const lines = await tx.orderItem.findMany({ where: { orderId: order.id }, orderBy: { itemId: "asc" } });
  for (const line of lines) {
    if (line.itemId) await tx.item.updateMany({
      where: { id: line.itemId, tenantId: order.tenantId, type: "merch", stockQty: { not: null } },
      data: { stockQty: { increment: line.qty } },
    });
  }
}
