"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { formatINR } from "@/lib/menu";
import { Help, Icon, Loading, primary, secondary, TableFrame } from "@/components/diner/table/TableFrame";
import ScanConfirmation from "@/components/diner/table/ScanConfirmation";

function TableInner() {
  const params = useSearchParams();
  const legacy = params.get("legacy");
  const [binding, setBinding] = useState(undefined);
  const [legacyScan, setLegacyScan] = useState(null);
  const [legacyError, setLegacyError] = useState("");

  const [failed, setFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (legacy) return;
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/table-session", { cache: "no-store" });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (active) { setBinding(data); setFailed(false); }
      } catch { if (active) setFailed(true); }
    }
    load();
    window.addEventListener("focus", load);
    return () => { active = false; window.removeEventListener("focus", load); };
  }, [legacy]);

  useEffect(() => {
    if (!legacy) return;
    fetch(`/api/tables/${encodeURIComponent(legacy)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error("This table code is not available. Please ask at the counter.");
        return r.json();
      })
      .then((t) => setLegacyScan({ cafe: { name: "" }, table: { label: t.label }, branch: { name: t.branchName || "" }, browseOnly: false }))
      .catch((e) => setLegacyError(e.message));
  }, [legacy]);

  async function leave() {
    setLeaving(true);
    try {
      const res = await fetch("/api/table-session", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tableId: binding.tableId }) });
      if (!res.ok) throw new Error();
      window.location.replace("/table");
    } catch { setFailed(true); setLeaving(false); }
  }
  if (legacy) return <ScanConfirmation scan={legacyScan} error={legacyError} tableId={legacy} />;
  if (failed) return <Help title="Can’t check your table" message="Check your connection and try again." retry={() => window.location.reload()} />;
  if (binding === undefined) return <Loading label="Checking your table…" />;
  if (!binding?.tableId) return <Help title="No table on this phone" message="Open your camera and scan the QR code on your table. You can also browse the menu or order at the counter." />;
  const orders = binding.orders || [];
  return <TableFrame title={`Table ${binding.table}`} branch={binding.branch} photo={!orders.length}>
    <div className="my-6 border-y border-line py-4">
      {orders.length ? <>
        <h2 className="mb-2 text-xl font-semibold">Your orders</h2>
        {orders.map(o => <Link key={o.id} href={`/order/${o.id}`} className="flex items-center gap-3 py-3">
          <span className="flex-1 text-sm"><strong className="block">{o.orderNo}</strong>
            {o.status === "cancelled" ? "Cancelled" : o.paymentStatus !== "paid" ? "Payment pending" : ({ placed: "In the queue", preparing: "Preparing", ready: "On its way", completed: "Served" })[o.status]}</span>
          <span className="tabular-nums">{formatINR(o.total)}</span><Icon name="arrow" />
        </Link>)}
      </> : <p className="text-sm leading-relaxed text-muted">Orders placed on this phone will appear here. Each guest can order separately.</p>}
    </div>
    {!binding.accepting && <p className="mb-4 text-sm">This outlet is taking a break from orders.</p>}
    <Link href="/menu" className={primary}>{orders.length && binding.accepting ? "Order more" : "Browse menu"} <Icon name="arrow" /></Link>
    <Link className={secondary} href="/track">Find a previous order</Link>
    {confirm ? <div className="mt-4 rounded-xl bg-accent-tint p-4 text-sm">
      <p>Leave table {binding.table}? Orders already placed will still go to this table.</p>
      <div className="mt-2 flex justify-between"><button className={secondary} onClick={() => setConfirm(false)}>Stay here</button>
        <button disabled={leaving} className="min-h-12 font-bold text-error" onClick={leave}>{leaving ? "Leaving…" : "Yes, leave table"}</button></div>
    </div> : <button className={secondary + " mx-auto text-muted"} onClick={() => setConfirm(true)}>Leave table</button>}
  </TableFrame>;
}

export default function TablePage() {
  return <Suspense fallback={<Loading label="Checking your table…" />}><TableInner /></Suspense>;
}
