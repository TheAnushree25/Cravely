"use client";

import { useEffect, useState } from "react";
import { Button, Field, Input, More, Panel, Problem } from "@/components/console/kit";
import Icon from "@/components/console/Icon";
import { formatINR } from "@/lib/menu";

export const WAYS = { cash: "Cash", upi: "UPI", card: "Card", other: "Other" };
const ICON = { cash: "cash", upi: "phone", card: "card", other: "more" };
const KEY = "cravely:way";

export function Ways({ value, onChange, ways = Object.keys(WAYS) }) {
  return (
    <div role="group" aria-label="How the guest pays" className="grid grid-cols-4 gap-2">
      {ways.map((w) => (
        <button key={w} type="button" aria-pressed={value === w} onClick={() => onChange(w)}
          className={`flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl text-sm font-bold transition duration-150 ${value === w ? "bg-brand-tint text-brand-dark ring-2 ring-inset ring-brand" : "bg-canvas text-ink/75 hover:bg-line/50"}`}>
          <Icon name={ICON[w] || "cash"} size={22} />{WAYS[w]}
        </button>
      ))}
    </div>
  );
}

// The amount, how the guest pays, and for cash how much goes back. The same box takes the
// money for a bill at the till and for an order from a phone.
//   onTake({ method, reference })   children  anything that has to be settled first
export default function TakePayment({ open, total, title = "Take payment", note, busy, error, ready = true, onTake, onClose, children }) {
  const [method, setMethod] = useState("cash");
  const [given, setGiven] = useState("");
  const [reference, setReference] = useState("");
  useEffect(() => {
    if (!open) return;
    setGiven(""); setReference("");
    try { const last = localStorage.getItem(KEY); if (last && WAYS[last]) setMethod(last); } catch { /* fine */ }
  }, [open]);
  const pick = (m) => { setMethod(m); try { localStorage.setItem(KEY, m); } catch { /* fine */ } };
  const back = Number(given || 0) - total;
  const notes = [...new Set([50, 100, 200, 500].map((n) => Math.ceil(total / n) * n))].filter((n) => n > total).slice(0, 3);

  return (
    <Panel small open={open} onClose={() => !busy && onClose()} title={title} note={note}
      footer={<Button className="w-full !min-h-[52px] text-base" busy={busy} disabled={!ready} onClick={() => onTake({ method, reference: reference.trim() })}>{formatINR(total)} received</Button>}>
      <p className="py-3 text-center font-serif text-[52px] font-medium leading-none tracking-tight tabular-nums">{formatINR(total)}</p>
      <div className="mt-4 space-y-4">
        <Ways value={method} onChange={pick} />
        {method === "cash" && total > 0 && (
          <div className="rounded-2xl bg-canvas p-4">
            <div className="flex items-end gap-3">
              <Field label="Cash from the guest" className="min-w-0 flex-1"><Input inputMode="numeric" placeholder={String(total)} value={given} onChange={(e) => setGiven(e.target.value.replace(/\D/g, "").slice(0, 7))} /></Field>
              <p className="min-w-[96px] pb-1 text-right"><span className="block text-[13px] text-muted">Give back</span><span className="font-serif text-2xl font-medium tabular-nums">{formatINR(Math.max(0, back))}</span></p>
            </div>
            {notes.length > 0 && <div className="mt-3 flex gap-2">{notes.map((n) => <Button key={n} small tone="plain" onClick={() => setGiven(String(n))}>{formatINR(n)}</Button>)}</div>}
          </div>
        )}
        {method !== "cash" && <More label="Add a payment reference"><Field label="Reference" hint="The last digits of the UPI or card slip, if you want to find it again."><Input maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} /></Field></More>}
        {children}
        {error && <Problem error={error} />}
      </div>
    </Panel>
  );
}
