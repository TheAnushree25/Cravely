"use client";

import { useCallback, useEffect, useState } from "react";
import { queryString, send, useAction, useApi, useSettled } from "@/components/console/api";
import { Button, buttonClass, Empty, Field, Input, Loaded, Panel, Pill, Problem } from "@/components/console/kit";
import { useCan } from "@/components/console/Shell";
import { formatINR } from "@/lib/menu";
import { stamp } from "@/modules/shared/time";
import ManagerApproval from "./ManagerApproval";

const BACK = { cash: "Give it back in cash.", upi: "Send it back with your UPI app.", card: "Refund it on the card machine.", other: "Give it back the way it was paid." };

export function VoidBill({ bill, branchId, onClose, onDone }) {
  const alone = useCan("till.void");
  const [reason, setReason] = useState("");
  const [approval, setApproval] = useState({});
  const { busy, error, setError, run } = useAction();
  useEffect(() => { setReason(""); setApproval({}); setError(""); }, [bill?.id, setError]);
  const approve = useCallback((v) => setApproval(v), []);
  const go = () => run(async () => {
    const { method, total } = await send(`/api/pos/orders/${bill.id}/void`, { body: { reason, ...approval } });
    onDone(total ? `The bill is void. ${formatINR(total)}: ${BACK[method] || BACK.other}` : "The bill is void.");
  });
  return (
    <Panel small open={!!bill} onClose={() => !busy && onClose()} title="Void this bill?" note={bill ? `${bill.invoiceNo}, ${formatINR(bill.total)}` : ""}
      footer={<><Button tone="plain" disabled={busy} onClick={onClose}>Keep it</Button><Button tone="danger" busy={busy} disabled={!reason.trim() || (!alone && !(approval.approverId && approval.pin))} onClick={go}>Void the bill</Button></>}>
      <div className="space-y-4">
        <Field label="Reason" hint="It stays in the day's report."><Input maxLength={160} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Wrong item, guest left…" /></Field>
        {bill && !alone && <ManagerApproval branchId={branchId} cap="till.void" value={approval} onChange={approve} />}
        {error && <Problem error={error} />}
      </div>
    </Panel>
  );
}

// The last bills of this outlet: to print one again or to void it.
export default function RecentBills({ open, branchId, onClose, onVoided }) {
  const [q, setQ] = useState("");
  const [voiding, setVoiding] = useState(null);
  const words = useSettled(q);
  const list = useApi(open ? `/api/pos/orders${queryString({ branchId, q: words })}` : null);
  return (
    <>
      <Panel open={open} onClose={onClose} title="Recent bills">
        <Input type="search" aria-label="Find a bill" placeholder="Bill number or guest's phone" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-3">
          <Loaded of={list}>
            {({ bills }) => bills.length ? (
              <ul className="divide-y divide-line/70">
                {bills.map((b) => (
                  <li key={b.id} className="py-4">
                    <div className="flex items-baseline justify-between gap-3"><p className="font-bold">{b.invoiceNo}</p><p className={`font-semibold tabular-nums ${b.voided ? "text-muted line-through" : ""}`}>{formatINR(b.total)}</p></div>
                    <p className="mt-0.5 text-sm text-muted">{b.items}</p>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <span className="text-[13px] text-muted">{stamp(b.at)}</span>
                      <span className="flex items-center gap-2">{b.voided ? <Pill tone="bad">Void</Pill> : <Button small tone="quiet" onClick={() => setVoiding(b)}>Void</Button>}<a className={buttonClass("plain", true)} href={`/print/invoice/${b.id}`} target="_blank" rel="noreferrer">Print</a></span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <Empty title={words ? "No bill matches" : "No bills yet"} />}
          </Loaded>
        </div>
      </Panel>
      <VoidBill bill={voiding} branchId={branchId} onClose={() => setVoiding(null)} onDone={(text) => { setVoiding(null); list.reload(); onVoided(text); }} />
    </>
  );
}
