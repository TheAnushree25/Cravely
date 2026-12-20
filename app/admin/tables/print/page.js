"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CARDS } from "@/modules/branches/print";

export default function PrintTablesPage() {
  const [tables, setTables] = useState([]);
  const [loaded, setLoaded] = useState(0);
  const [error, setError] = useState("");
  const [back, setBack] = useState("/admin/tables");
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const ids = new Set(query.getAll("id"));
    if (query.get("branchId")) setBack(`/admin/tables?branchId=${encodeURIComponent(query.get("branchId"))}`);
    fetch("/api/tables?branchId=" + encodeURIComponent(query.get("branchId") || ""), { cache: "no-store" })
      .then(async r => {
        if (!r.ok) throw new Error();
        const data = await r.json();
        const rows = data.filter(t => t.active && t.url && (!ids.size || ids.has(t.id)));
        if (!rows.length || (ids.size && rows.length !== ids.size)) throw new Error();
        setTables(rows);
      }).catch(() => setError("Check your outlet and selected tables before printing."));
  }, []);
  const ready = tables.length > 0 && loaded === tables.length && !error;
  // The size is the outlet's own choice, on its settings tab.
  const card = CARDS[tables[0]?.card] || CARDS.medium;
  return <main className="text-ink">
    <style>{`@media print {
      @page { size: A4; margin: 10mm; }
      nav, aside, header, .no-print { display: none !important; }
      body, .print-sheet { background: white !important; color: black; }
      body *:has(.print-sheet) { padding: 0 !important; margin: 0 !important; display: block !important; }
      .print-sheet .labels { display: grid; grid-template-columns: repeat(${card.across},minmax(0,1fr)); gap: 6mm; }
      .print-sheet article { break-inside: avoid; page-break-inside: avoid; }
      .print-sheet img { width: ${card.mm}mm; height: ${card.mm}mm; }
      .print-sheet[data-ready=false] .labels { display: none; }
    }`}</style>
    <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3">
      <Link href={back} className="text-sm underline">Back to tables</Link>
      <button disabled={!ready} onClick={() => window.print()} className="table-primary min-h-12 rounded-xl px-6 text-sm font-semibold disabled:opacity-50">Print or save PDF</button>
    </div>
    {error ? <p role="alert">{error}</p> : !ready && <p role="status">Preparing QR codes…</p>}
    <div className="print-sheet" data-ready={!!ready}>
      <div className="labels grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {tables.map(t => <article key={t.id} className="rounded-2xl border border-ink bg-white p-5 text-center [overflow-wrap:anywhere]">
          <p className="text-sm font-semibold">{t.cafe} · {t.branch}</p>
          <h1 className="mt-2 text-3xl font-semibold">Table {t.label}</h1>
          <img alt={`QR for table ${t.label}`} className="mx-auto my-2 h-48 w-48" src={`/api/tables/${t.id}/qr`} onLoad={() => setLoaded(n => n + 1)} onError={() => setError("A QR code failed to load. Refresh before printing.")} />
          <p className="font-bold">Scan to order</p>
          <p className="mt-1 text-sm">Open your camera to view the menu and track your order.</p>
          <p className="mt-3 text-xs">{new URL(t.url).host} · Help at the counter</p>
        </article>)}
      </div>
    </div>
  </main>;
}
