"use client";

import { useState } from "react";
import { send } from "@/components/console/api";
import TakePayment from "@/components/admin/pos/TakePayment";

// The guest pays an order from their phone at the counter. `order` = { id, no, total }.
export default function CollectPayment({ order, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function take({ method, reference }) {
    setBusy(true); setError("");
    try {
      const { paidOnline } = await send(`/api/admin/orders/${order.id}/collect`, { body: { method, reference, total: order.total } });
      onDone(paidOnline ? "This guest had already paid online. Don't take the money again." : "Paid. The kitchen has it now.");
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <TakePayment open={!!order} total={order?.total || 0} title="Take payment" note={order ? `Order ${order.no}` : ""} busy={busy} error={error} onTake={take} onClose={() => { setError(""); onClose(); }} />;
}
