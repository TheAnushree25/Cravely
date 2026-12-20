"use client";

import { useEffect, useState } from "react";
import { send, useAction } from "@/components/console/api";
import { Button, Field, Input, Panel, Problem } from "@/components/console/kit";

const WHY = ["The guest changed their mind", "Something ran out", "Ordered twice", "We're closing"];

// Ends an order early. `order` = { id, no, paid, version }.
export default function CancelOrder({ order, onClose, onDone }) {
  const [reason, setReason] = useState("");
  const { busy, error, setError, run } = useAction();
  useEffect(() => { setReason(""); setError(""); }, [order?.id, setError]);
  const go = () => run(async () => {
    await send(`/api/orders/${order.id}`, { method: "PATCH", body: { status: "cancelled", version: order.version, reason } });
    onDone(order.paid ? "Cancelled. The payment is under Refunds." : "Cancelled.");
  });
  return (
    <Panel small open={!!order} onClose={() => !busy && onClose()} title="Cancel this order?" note={order ? `Order ${order.no}` : ""}
      footer={<><Button tone="plain" disabled={busy} onClick={onClose}>Keep it</Button><Button tone="danger" busy={busy} disabled={!reason.trim()} onClick={go}>Cancel order</Button></>}>
      <div className="flex flex-wrap gap-2">
        {WHY.map((w) => <button key={w} type="button" aria-pressed={reason === w} onClick={() => setReason(w)} className={`min-h-10 rounded-full px-4 text-sm font-semibold transition-colors ${reason === w ? "bg-brand-tint text-brand-dark" : "bg-canvas text-ink/75 hover:bg-line/50"}`}>{w}</button>)}
      </div>
      <Field label="Reason" className="mt-4"><Input maxLength={160} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      {order?.paid && <p className="mt-3 text-sm text-muted">This order is paid. Cancelling puts the money on the refund list.</p>}
      {error && <Problem error={error} className="mt-4" />}
    </Panel>
  );
}
