"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { numberOf, placeOf } from "@/components/admin/orders/words";
import { queryString, send, useAction, useApi } from "@/components/console/api";
import { Button, Empty, Field, Input, Loaded, PageHead, Panel, Problem } from "@/components/console/kit";
import { useNow, useOutlet } from "@/components/console/outlet";
import { useCan } from "@/components/console/Shell";
import { minutesBetween } from "@/modules/shared/time";

const COLUMNS = [
  { id: "placed", title: "New", to: "preparing", next: "Start", tone: "main" },
  { id: "preparing", title: "Being made", to: "ready", next: "Ready", tone: "main" },
  { id: "ready", title: "Ready to serve", to: "completed", next: "Served", tone: "plain" },
];

// A soft two-note bell for a new ticket. Browsers only allow sound after a click, which is
// what the button is for.
function useBell() {
  const audio = useRef(null);
  const [on, setOn] = useState(false);
  const ring = () => {
    const a = audio.current;
    if (!a) return;
    for (const [hz, after] of [[880, 0], [1174.7, 0.16]]) {
      const tone = a.createOscillator(), level = a.createGain(), at = a.currentTime + after;
      tone.frequency.value = hz;
      level.gain.setValueAtTime(0.0001, at);
      level.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
      level.gain.exponentialRampToValueAtTime(0.0001, at + 0.7);
      tone.connect(level).connect(a.destination);
      tone.start(at); tone.stop(at + 0.75);
    }
  };
  const toggle = () => {
    if (!on) { audio.current ||= new AudioContext(); audio.current.resume(); ring(); }
    setOn(!on);
  };
  return { on, toggle, ring: () => on && ring() };
}

function Ticket({ o, column, now, busy, onStep, onMore }) {
  const waiting = minutesBetween(column.id === "ready" ? o.readyAt || o.createdAt : o.paidAt || o.createdAt, now);
  const left = o.etaHighAt && column.id !== "ready" ? minutesBetween(now, o.etaHighAt) : null;
  const late = left !== null ? left < 0 : waiting >= 15;
  return (
    <li className={`sheet fade-up p-5 ${late ? "!shadow-[0_0_0_2px_rgb(var(--error)/.55),0_18px_40px_-28px_rgb(var(--ink)/.3)]" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-serif text-[30px] font-medium leading-none tracking-tight">{o.tableLabel ? `Table ${o.tableLabel}` : numberOf(o)}</p>
          <p className="mt-1.5 text-sm text-muted">{[o.tableLabel ? numberOf(o) : placeOf(o), o.guest].filter(Boolean).join(" · ")}</p>
        </div>
        <p className={`shrink-0 text-right text-sm font-bold tabular-nums ${late ? "text-error" : "text-muted"}`}>
          {left !== null ? (left < 0 ? `${-left} min late` : `${left} min left`) : `${waiting} min`}
        </p>
      </div>
      <ul className="mt-4 space-y-2.5">
        {o.items.map((i) => (
          <li key={i.id} className="flex gap-3 text-[17px] font-semibold leading-snug">
            <span className="w-7 shrink-0 tabular-nums text-brand">{i.qty}×</span>
            <span className="min-w-0">{i.name}
              {[i.size !== "Regular" && i.size, i.milk].filter(Boolean).length > 0 && <span className="block text-sm font-medium text-muted">{[i.size !== "Regular" && i.size, i.milk].filter(Boolean).join(", ")}</span>}
              {i.note && <span className="mt-1 block rounded-lg bg-accent px-2 py-1 text-sm font-semibold">{i.note}</span>}
            </span>
          </li>
        ))}
      </ul>
      {o.kitchenNote && <p className="mt-3 rounded-xl bg-accent px-3 py-2 text-sm font-semibold">{o.kitchenNote}</p>}
      <div className="mt-5 flex items-center gap-2">
        <Button tone={column.tone} className="flex-1 !min-h-12" disabled={busy} onClick={() => onStep(column.to)}>{column.next}</Button>
        {column.id !== "ready" && <Button tone="plain" className="!min-h-12" onClick={onMore}>More time</Button>}
        <a href={`/print/kot/${o.id}`} target="_blank" rel="noreferrer" aria-label={`Print ticket ${numberOf(o)}`} className="px-2 text-sm font-semibold text-brand-dark hover:underline">Print</a>
      </div>
    </li>
  );
}

function MoreTime({ order, onClose, onDone }) {
  const [minutes, setMinutes] = useState(10);
  const [reason, setReason] = useState("");
  const { busy, error, setError, run } = useAction();
  useEffect(() => { setMinutes(10); setReason(""); setError(""); }, [order?.id, setError]);
  return (
    <Panel small open={!!order} onClose={() => !busy && onClose()} title="How long will it take?" note={order ? `${numberOf(order)}. The guest sees this on their phone.` : ""}
      footer={<Button busy={busy} onClick={() => run(async () => { await send(`/api/admin/orders/${order.id}/eta`, { body: { remainingMins: minutes, reason, expectedVersion: order.version } }); onDone(); })}>Tell the guest {minutes} min</Button>}>
      <div role="group" aria-label="Minutes" className="grid grid-cols-5 gap-2">
        {[5, 10, 15, 20, 30].map((m) => <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)} className={`min-h-14 rounded-2xl font-serif text-xl font-medium transition-colors ${minutes === m ? "bg-brand-tint text-brand-dark ring-2 ring-inset ring-brand" : "bg-canvas hover:bg-line/50"}`}>{m}</button>)}
      </div>
      <Field label="Reason (only your team sees it)" className="mt-4"><Input maxLength={160} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      {error && <Problem error={error} className="mt-4" />}
    </Panel>
  );
}

export default function Kitchen() {
  const [branchId, picker] = useOutlet();
  const board = useApi(branchId ? `/api/admin/orders/board${queryString({ branchId })}` : null, { every: 4000 });
  const [slow, setSlow] = useState(null);
  const { busy, error, run } = useAction();
  const bell = useBell();
  const now = useNow(10);
  const seen = useRef(null);
  const counter = useCan("orders.collect");

  useEffect(() => {
    if (!board.data) return;
    const ids = board.data.placed.map((o) => o.id);
    if (seen.current && ids.some((id) => !seen.current.has(id))) bell.ring();
    seen.current = new Set(ids);
  }, [board.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = (o, to) => run(async () => { try { await send(`/api/orders/${o.id}`, { method: "PATCH", body: { status: to, version: o.version } }); } finally { await board.reload(); } });

  return (
    <div data-wide>
      <PageHead title="Kitchen">
        {picker}<Button tone="plain" aria-pressed={bell.on} onClick={bell.toggle}>{bell.on ? "Bell is on" : "Ring for new orders"}</Button>
      </PageHead>
      {error && <Problem error={error} className="mb-4" />}
      <Loaded of={board}>
        {(b) => (
          <>
            {b.awaitingPayment.length > 0 && (
              <p className="mb-5 rounded-2xl bg-accent-tint px-5 py-3 text-sm">
                <b>{b.awaitingPayment.length === 1 ? "1 order is" : `${b.awaitingPayment.length} orders are`} waiting for payment.</b> {counter ? <Link href="/admin/orders" className="font-semibold text-brand-dark underline">Take the payment</Link> : "It comes here once it is paid."}
              </p>
            )}
            {b.placed.length + b.preparing.length + b.ready.length === 0
              ? <div className="sheet"><Empty title="All caught up">New tickets show up here as soon as they are paid.</Empty></div>
              : (
                <div className="grid items-start gap-5 lg:grid-cols-3">
                  {COLUMNS.map((c) => (
                    <section key={c.id} aria-label={c.title}>
                      <h2 className="mb-3 flex items-baseline gap-2 px-1 font-sans text-[15px] font-bold">{c.title}<span className="tabular-nums text-muted">{b[c.id].length}</span></h2>
                      {b[c.id].length
                        ? <ul className="space-y-4">{b[c.id].map((o) => <Ticket key={o.id} o={o} column={c} now={now} busy={busy} onStep={(to) => step(o, to)} onMore={() => setSlow(o)} />)}</ul>
                        : <p className="rounded-[1.25rem] border border-dashed border-line px-5 py-8 text-center text-sm text-muted">Nothing here</p>}
                    </section>
                  ))}
                </div>
              )}
          </>
        )}
      </Loaded>
      <MoreTime order={slow} onClose={() => setSlow(null)} onDone={() => { setSlow(null); board.reload(); }} />
    </div>
  );
}
