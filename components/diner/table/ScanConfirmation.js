"use client";

import Link from "next/link";
import { useState } from "react";
import { Help, Icon, Loading, primary, secondary, TableFrame } from "./TableFrame";

export default function ScanConfirmation({ scan, error, code, tableId }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [previous, setPrevious] = useState(null);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/table-session", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, tableId, ...(previous && { switchChoice: "switch", expectedBindingId: previous.expectedBindingId }) }),
      });
      const data = await res.json();
      if (data.code === "SWITCH_REQUIRED") setPrevious(data);
      else if (!res.ok) setMsg(data.error || "Please scan your table again.");
      else {
        // Reload branch-specific menu data and bag together after the cookie changes.
        window.location.replace("/menu");
        return;
      }
    } catch { setMsg("We couldn’t connect. Check your signal and try again."); }
    setBusy(false);
  }

  if (!scan && !error) return <Loading label="Checking your table…" />;
  if (!scan) return <Help title="Ask at the counter" message={error} />;
  return <TableFrame cafe={scan.cafe.name} branch={scan.branch.name} title={`Table ${scan.table.label}`}>
    <div className="my-6 border-y border-line py-5 text-[15px] leading-relaxed" aria-live="polite">
      {previous ? <><strong>Move from table {previous.current} at {previous.currentBranch}?</strong><p className="mt-1 text-muted">New orders will go to {scan.table.label}. Existing orders stay at the original table.</p></> :
        scan.browseOnly ? <>{scan.reason} You can still browse the menu.</> :
        <><strong>Is this your table?</strong><p className="mt-1 text-muted">Choose your favourites and follow your order here. We’ll bring it to you.</p></>}
    </div>
    {msg && <p role="alert" className="mb-4 text-sm text-error">{msg}</p>}
    <button className={primary} onClick={confirm} disabled={busy}>
      {busy ? "Opening menu…" : previous ? `Switch to ${scan.table.label}` : scan.browseOnly ? "Browse menu" : "Yes, show me the menu"}
      <Icon name="arrow" />
    </button>
    {previous ? <Link href="/table" className={secondary}>Keep my current table</Link> :
      <p className="mt-4 text-center text-sm text-muted">Wrong table? Scan the code at your seat.</p>}
    <Link href="/track" className={secondary}>Find an existing order</Link>
  </TableFrame>;
}
