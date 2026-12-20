"use client";

import { useState } from "react";
import { useApi } from "@/components/console/api";
import { Button, buttonClass, Loaded, More, Panel, Pill, useNote } from "@/components/console/kit";
import { useCan } from "@/components/console/Shell";
import { formatPaise } from "@/modules/shared/money";
import { clock, stamp } from "@/modules/shared/time";
import CancelOrder from "./CancelOrder";
import CollectPayment from "./CollectPayment";
import { stateOf, WAY } from "./words";

const MOVE = { void: "Given back", refund: "Refunded" };

// One order from top to bottom, with what can still be done about it.
export default function OrderPanel({ id, onClose, onChange }) {
  const order = useApi(id ? `/api/admin/orders/${id}` : null);
  const [collecting, setCollecting] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [note, say] = useNote();
  const mayCancel = useCan("orders.cancel"), mayCollect = useCan("orders.collect");
  const o = order.data?.id === id ? order.data : null;
  const open = o && ["placed", "preparing", "ready"].includes(o.status);
  const done = (text) => { setCollecting(null); setCancelling(null); say(text); order.reload(); onChange?.(); };

  return (
    <>
      <Panel open={!!id} onClose={onClose} title={o ? `Order ${o.no}` : "Order"} note={o ? [o.place, o.guest, o.outlet].filter(Boolean).join(" · ") : ""}
        footer={o && <>
          {open && mayCancel && o.source !== "pos" && <Button tone="quiet" onClick={() => setCancelling(o)}>Cancel order</Button>}
          <a className={buttonClass(open && !o.paid && mayCollect ? "plain" : "main")} href={`/print/invoice/${o.id}`} target="_blank" rel="noreferrer">Print bill</a>
          {open && !o.paid && mayCollect && <Button onClick={() => setCollecting(o)}>Take payment</Button>}
        </>}>
        <Loaded of={{ ...order, data: o }}>
          {() => (
            <div className="space-y-5">
              <div className="flex items-center gap-2"><Pill tone={stateOf(o).tone}>{stateOf(o).label}</Pill><span className="text-sm text-muted">{stamp(o.at)}</span></div>
              {o.cancelReason && <p className="rounded-2xl bg-error-tint px-4 py-3 text-sm text-error">{o.cancelReason}</p>}
              {o.note && <p className="rounded-2xl bg-accent-tint px-4 py-3 text-sm"><b>Note:</b> {o.note}</p>}
              <ul className="space-y-3">
                {o.lines.map((l, i) => (
                  <li key={i} className="flex gap-3 text-[15px]">
                    <span className="w-6 shrink-0 font-bold tabular-nums text-brand">{l.qty}</span>
                    <span className="min-w-0 flex-1">{l.name}{l.detail && <span className="block text-[13px] text-muted">{l.detail}</span>}</span>
                    <span className="tabular-nums">{formatPaise(l.paise)}</span>
                  </li>
                ))}
              </ul>
              <dl className="space-y-1.5 border-t border-line pt-4 text-sm">
                {o.rows.map((r) => <div key={r.label} className="flex justify-between text-muted"><dt>{r.label}</dt><dd className="tabular-nums">{formatPaise(r.paise)}</dd></div>)}
                <div className="flex items-baseline justify-between pt-1.5"><dt className="font-bold">Total</dt><dd className="font-serif text-2xl font-medium tabular-nums">{formatPaise(o.totalPaise)}</dd></div>
                <div className="flex justify-between text-muted"><dt>Payment</dt><dd>{o.paidWith}</dd></div>
              </dl>
              {o.moves.map((m) => <p key={m.id} className="rounded-2xl bg-canvas px-4 py-3 text-sm">{MOVE[m.kind] || "Moved"} {formatPaise(m.amountPaise)} ({WAY[m.method] || m.method}) by {m.by}{m.approvedBy ? `, approved by ${m.approvedBy}` : ""}, {stamp(m.at)}</p>)}
              <More label="What happened when">
                <ol className="space-y-2 text-sm">
                  {o.steps.map((s, i) => <li key={i} className="flex justify-between gap-4"><span>{s.what}{s.by && <span className="text-muted"> by {s.by}</span>}</span><span className="shrink-0 tabular-nums text-muted">{clock(s.at)}</span></li>)}
                </ol>
                {(o.phone || o.invoiceNo || o.soldBy) && <p className="text-sm text-muted">{[o.phone, o.invoiceNo && `Bill ${o.invoiceNo}`, o.soldBy && `Sold by ${o.soldBy}`, o.approvedBy && `Approved by ${o.approvedBy}`].filter(Boolean).join(" · ")}</p>}
              </More>
            </div>
          )}
        </Loaded>
      </Panel>
      <CollectPayment order={collecting} onClose={() => setCollecting(null)} onDone={done} />
      <CancelOrder order={cancelling} onClose={() => setCancelling(null)} onDone={done} />
      {note}
    </>
  );
}
