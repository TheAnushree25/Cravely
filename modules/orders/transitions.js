const NEXT = {
  placed: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export function canTransition(from, to, { paid, role } = {}) {
  if (!NEXT[from]?.includes(to)) return false;
  if (from === "placed" && to === "preparing" && !paid) return false;
  if (to === "cancelled" && !["owner", "manager", "admin", "staff"].includes(role) && role !== "system") return false;
  return true;
}

export function dinerCopy(order) {
  if (order.status === "cancelled") return "Cancelled";
  if (order.paymentStatus !== "paid") return "Awaiting payment · preparation starts after payment";
  if (order.status === "placed") return "Order received";
  if (order.status === "preparing") return "Preparing";
  if (order.status === "ready") return order.fulfilment === "dinein" ? `Ready in kitchen · coming to ${order.tableLabel || "your table"}` : "Ready for pickup";
  if (order.status === "completed") return order.fulfilment === "dinein" ? "Served" : "Collected";
  return order.status;
}
