import { themeOf } from "@/modules/branding/variants";
import { stamp } from "@/modules/shared/time";

const PAID_BY = { cash: "Cash", upi: "UPI", card: "Card" };

// The same ending as ReceiptFooter in components/diner/ThemeSlots.js draws, as plain lines.
function endOf(order, cafe) {
  const { receiptFooter: look } = themeOf(cafe.theme);
  return [
    look === "plain" ? "" : "Thank you for coming",
    order.branch?.receiptFooter,
    look === "contact" ? [cafe.contactPhone, cafe.contactEmail].filter(Boolean).join(" · ") : "",
  ].filter(Boolean);
}

// Everything a receipt says, taken from what was saved with the order. The page and the PDF
// are both made from this, so they can't disagree. It holds no link, key or phone number.
export function receiptView(order, cafe) {
  const paise = (key) => order[`${key}Paise`] ?? (order[key] || 0) * 100;
  const paid = order.paymentStatus === "paid";
  const cancelled = order.status === "cancelled" || !!order.voidedAt;
  const back = order.refundState === "done";
  const less = (label, key) => (paise(key) > 0 ? [{ label, paise: -paise(key) }] : []);

  return {
    title: paid && !cancelled ? "Receipt" : "Order summary",
    notice: cancelled
      ? `This order was cancelled.${paid ? (back ? " The payment was given back." : " Ask the team about the payment.") : ""}`
      : paid ? null : "Not paid yet. This is a summary of your order, not proof of payment.",
    cafe: cafe.storeName || cafe.name,
    outlet: { name: order.branch?.name || "", address: order.branch?.address || cafe.address || "", gstin: order.branch?.gstin || cafe.gstin || "", fssai: cafe.fssaiLicense || "" },
    orderNo: order.orderNo || order.id.slice(-6).toUpperCase(),
    invoiceNo: order.invoiceNo || "",
    placedAt: stamp(order.createdAt),
    paidAt: paid && order.paidAt ? stamp(order.paidAt) : "",
    service: order.tableLabel ? `Table ${order.tableLabel}` : order.source === "pos" ? "At the counter" : "Pickup",
    lines: order.items.map((l) => ({
      name: l.name, detail: [l.size === "Regular" ? "" : l.size, l.milk].filter(Boolean).join(", "), qty: l.qty, paise: (l.unitPaise ?? l.unit * 100) * l.qty,
    })),
    rows: [
      { label: "Subtotal", paise: paise("subtotal") },
      ...less(order.discountCode ? `Promo ${order.discountCode}` : "Discount", "discount"),
      ...less(order.rewardTitle || "Points used", "loyaltyDiscount"),
      ...less("App reward", "reward"),
      ...(paise("cgst") || paise("sgst")
        ? [{ label: "CGST", paise: paise("cgst") }, { label: "SGST", paise: paise("sgst") }]
        : paise("tax") ? [{ label: "Tax", paise: paise("tax") }] : []),
    ],
    totalPaise: paise("total"),
    payment: !paid ? "Not paid" : PAID_BY[order.paymentMethod] || (order.payment === "online" ? "Paid online" : PAID_BY[order.payment] || "Paid"),
    footer: endOf(order, cafe),
  };
}
