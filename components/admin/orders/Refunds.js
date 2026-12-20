"use client";

import { useEffect, useState } from "react";
import { queryString, send, useAction, useApi } from "@/components/console/api";
import { Button, Card, Empty, Field, Input, Loaded, More, Panel, Pill, Problem, Table } from "@/components/console/kit";
import { Ways } from "@/components/admin/pos/TakePayment";
import { formatPaise } from "@/modules/shared/money";
import { ago } from "@/modules/shared/time";

function Settle({ row, onClose, onDone }) {
  const [form, setForm] = useState({});
  const { busy, error, setError, run } = useAction();
  useEffect(() => {
    setError("");
    if (row) setForm({ method: ["cash", "upi", "card"].includes(row.paidBy) ? row.paidBy : "other", reference: row.reference || "", note: "" });
  }, [row, setError]);
  const save = (state) => run(async () => {
    await send("/api/admin/orders/refunds", { body: {
      kind: row.kind, id: row.id, state, expectedVersion: row.kind === "order" ? row.version : undefined,
      method: row.paidBy === "online" && form.method === "other" ? "online" : form.method, amount: row.amountPaise / 100, reference: form.reference, note: form.note,
    } });
    onDone(state === "done" ? `${formatPaise(row.amountPaise)} is marked as paid back.` : "Marked as being looked into.");
  });
  return (
    <Panel small open={!!row} onClose={() => !busy && onClose()} title="Pay this back" note={row ? `${row.guest}, order ${row.orderNo}` : ""}
      footer={<>{row?.kind === "order" && row?.state === "due" && <Button tone="plain" disabled={busy} onClick={() => save("under_review")}>Still checking</Button>}<Button busy={busy} onClick={() => save("done")}>I paid it back</Button></>}>
      {row && (
        <div className="space-y-4">
          <p className="py-1 text-center font-serif text-[44px] font-medium leading-none tabular-nums">{formatPaise(row.amountPaise)}</p>
          <p className="text-center text-sm text-muted">{row.why}. {row.paidBy === "online" ? "It was paid online: refund it in your Razorpay account first, then mark it here." : "Give the money back first, then mark it here."}</p>
          <Ways value={form.method} onChange={(method) => setForm({ ...form, method })} />
          <Field label="Reference" hint={row.paymentId ? `Payment ${row.paymentId}` : undefined}><Input maxLength={80} value={form.reference || ""} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></Field>
          <More label="Add a note"><Field label="Note"><Input maxLength={160} value={form.note || ""} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field></More>
          {error && <Problem error={error} />}
        </div>
      )}
    </Panel>
  );
}

// Money guests should get back. Nothing here moves money: it is the list of what is owed and
// the record of who settled it.
export default function Refunds({ branchId, onChange }) {
  const list = useApi(`/api/admin/orders/refunds${queryString({ branchId })}`, { every: 60_000 });
  const [row, setRow] = useState(null);
  return (
    <>
      <Loaded of={list}>
        {({ refunds }) => (
          <Card flush>
            <Table label="Refunds" rows={refunds} rowKey={(r) => `${r.kind}:${r.id}`} onOpen={setRow}
              empty={<Empty title="Nothing to pay back">Cancelled orders that were paid for show up here.</Empty>}
              columns={[
                { key: "guest", label: "Guest", cell: (r) => r.guest },
                { key: "orderNo", label: "Order" },
                { key: "why", label: "Why" },
                { key: "state", label: "", cell: (r) => (r.state === "under_review" ? <Pill tone="warn">Being checked</Pill> : <span className="text-muted">{ago(r.since)}</span>) },
                { key: "amount", label: "Amount", end: true, cell: (r) => <b>{formatPaise(r.amountPaise)}</b> },
              ]} />
          </Card>
        )}
      </Loaded>
      <Settle row={row} onClose={() => setRow(null)} onDone={(text) => { setRow(null); list.reload(); onChange?.(text); }} />
    </>
  );
}
