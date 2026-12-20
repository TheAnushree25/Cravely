import { dinerCopy } from "@/modules/orders/transitions";

export function trackingSnapshot(order) {
  const overdue = !!(order.etaHighAt && order.paymentStatus === "paid" && !["completed", "cancelled", "ready"].includes(order.status) && new Date(order.etaHighAt) < new Date());
  return {
    version: order.version,
    orderNo: order.orderNo,
    branch: order.branch?.name || null,
    table: order.tableLabel,
    status: order.status,
    paymentStatus: order.paymentStatus,
    payment: order.payment, total: order.total,
    items: order.items?.map(({ name, size, milk, qty }) => ({ name, size, milk, qty })),
    fulfilment: order.fulfilment,
    overdue,
    copy: overdue ? "Taking longer than expected. We’re checking with the kitchen." : dinerCopy(order),
    serverNow: new Date().toISOString(),
    etaLowAt: order.etaLowAt,
    etaHighAt: order.etaHighAt,
    promisedAt: order.promisedAt,
    updatedAt: order.etaUpdatedAt || order.createdAt,
    steps: [
      { name: "placed", at: order.createdAt },
      order.paidAt ? { name: "paid", at: order.paidAt } : null,
      order.preparingAt ? { name: "preparing", at: order.preparingAt } : null,
      order.readyAt ? { name: "ready", at: order.readyAt } : null,
      order.completedAt ? { name: "completed", at: order.completedAt } : null,
      order.cancelledAt ? { name: "cancelled", at: order.cancelledAt } : null,
    ].filter(Boolean),
  };
}
