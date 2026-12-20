// What an order is called and which colour it gets, on every screen that lists orders.
export const STATE = {
  placed: { label: "New", tone: "info" },
  preparing: { label: "Being made", tone: "warn" },
  ready: { label: "Ready", tone: "good" },
  completed: { label: "Done", tone: "calm" },
  cancelled: { label: "Cancelled", tone: "bad" },
};
export const stateOf = (o) => (o.voided ? { label: "Void", tone: "bad" } : o.status === "cancelled" ? STATE.cancelled : !o.paid ? { label: "To pay", tone: "brand" } : STATE[o.status] || { label: o.status, tone: "calm" });

export const WAY = { cash: "Cash", upi: "UPI", card: "Card", other: "Other", online: "Online", counter: "At the counter" };
export const numberOf = (o) => o.orderNo || o.invoiceNo || o.id.slice(-6).toUpperCase();
export const placeOf = (o) => (o.tableLabel ? `Table ${o.tableLabel}` : o.source === "pos" ? "Counter" : "Pickup");
