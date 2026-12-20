"use client";

import { useEffect, useState } from "react";
import OpenTill from "@/components/admin/pos/OpenTill";
import { newKey, queryString, send, useAction, useApi } from "@/components/console/api";
import { Button, Card, Empty, Field, Input, Loaded, More, PageHead, Panel, Pill, Problem, Table, Tabs, useNote } from "@/components/console/kit";
import { useOutlet } from "@/components/console/outlet";
import { formatPaise } from "@/modules/shared/money";
import { clock, shortDay, stamp } from "@/modules/shared/time";

const digits = (v, max = 7) => v.replace(/\D/g, "").slice(0, max);
const gap = (paise) => (paise === 0 ? <Pill tone="good">Exact</Pill> : <Pill tone="bad">{formatPaise(Math.abs(paise))} {paise < 0 ? "short" : "over"}</Pill>);

function CloseTill({ open, shift, branchId, onClose, onDone }) {
  const [cash, setCash] = useState("");
  const [count, setCount] = useState({});
  const [note, setNote] = useState("");
  const [off, setOff] = useState(null);
  const { busy, error, setError, run } = useAction();
  useEffect(() => { setCash(""); setCount({}); setNote(""); setOff(null); setError(""); }, [open, setError]);
  const byNote = (n, v) => { const next = { ...count, [n]: digits(v, 4) }; setCount(next); setCash(String(Object.entries(next).reduce((s, [k, c]) => s + Number(k) * Number(c || 0), 0))); setOff(null); };
  const go = () => run(async () => {
    try {
      const { variancePaise } = await send("/api/pos/shift/close", { body: { branchId, shiftId: shift.id, countedCash: Number(cash || 0), note } });
      onDone(variancePaise ? `The till is closed, ${formatPaise(Math.abs(variancePaise))} ${variancePaise < 0 ? "short" : "over"}.` : "The till is closed. The cash is exact.");
    } catch (e) { if (e.data?.code === "EXPLAIN") setOff(e.data.variancePaise); throw e; }
  });
  return (
    <Panel small open={open} onClose={() => !busy && onClose()} title="Close the till" note="Count all the cash in the drawer."
      footer={<Button className="w-full !min-h-12" busy={busy} disabled={cash === "" || (off !== null && !note.trim())} onClick={go}>Close till</Button>}>
      <div className="space-y-4">
        <Field label="Cash in the drawer (₹)"><Input inputMode="numeric" value={cash} onChange={(e) => { setCash(digits(e.target.value)); setCount({}); setOff(null); }} className="!min-h-14 text-center font-serif !text-2xl" /></Field>
        <More label="Count by notes and coins">
          <div className="grid grid-cols-3 gap-3">{[500, 200, 100, 50, 20, 10, 5, 2, 1].map((n) => <Field key={n} label={`₹${n} ×`}><Input inputMode="numeric" placeholder="0" value={count[n] || ""} onChange={(e) => byNote(n, e.target.value)} /></Field>)}</div>
        </More>
        {error && <Problem error={error} />}
        {off !== null && <Field label="What happened?" hint="It is saved with this shift."><Input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
      </div>
    </Panel>
  );
}

function MoveCash({ open, branchId, onClose, onDone }) {
  const [form, setForm] = useState({ kind: "cash_out", amount: "", reason: "" });
  const [key, setKey] = useState("");
  const { busy, error, setError, run } = useAction();
  useEffect(() => { setForm({ kind: "cash_out", amount: "", reason: "" }); setKey(newKey()); setError(""); }, [open, setError]);
  const set = (next) => { setForm({ ...form, ...next }); setKey(newKey()); };
  return (
    <Panel small open={open} onClose={() => !busy && onClose()} title="Cash in or out"
      footer={<Button busy={busy} disabled={!form.amount || !form.reason.trim()} onClick={() => run(async () => { await send("/api/pos/shift/cash", { body: { branchId, ...form, amount: Number(form.amount), key } }); onDone("Written down."); })}>Save</Button>}>
      <div className="space-y-4">
        <Tabs label="Direction" value={form.kind} onChange={(kind) => set({ kind })} items={[{ id: "cash_out", label: "Taken out" }, { id: "cash_in", label: "Put in" }]} />
        <Field label="Amount (₹)"><Input inputMode="numeric" value={form.amount} onChange={(e) => set({ amount: digits(e.target.value) })} /></Field>
        <Field label="What for?"><Input maxLength={160} placeholder={form.kind === "cash_out" ? "Milk from next door" : "Change from the bank"} value={form.reason} onChange={(e) => set({ reason: e.target.value })} /></Field>
        {error && <Problem error={error} />}
      </div>
    </Panel>
  );
}

export default function ShiftPage() {
  const [branchId, picker] = useOutlet();
  const till = useApi(branchId ? `/api/pos/shift/current${queryString({ branchId })}` : null, { every: 60_000 });
  const [panel, setPanel] = useState("");
  const [note, say] = useNote();
  const done = (text) => { setPanel(""); say(text); till.reload(); };
  return (
    <>
      <PageHead title="Shift">{picker}</PageHead>
      <Loaded of={till}>
        {({ open, past, branch }) => (
          <div className="space-y-6">
            {open ? (
              <section className="sheet p-6 sm:p-8">
                <div className="flex flex-wrap items-end justify-between gap-6">
                  <div>
                    <Pill tone="good">Open</Pill>
                    <p className="mt-3 font-serif text-[34px] font-medium leading-tight tracking-tight">Since {clock(open.openedAt)}</p>
                    <p className="mt-1 text-muted">{shortDay(open.openedAt)}, opened by {open.openedBy} with {formatPaise(open.floatPaise)}</p>
                  </div>
                  <div className="flex gap-2"><Button tone="plain" onClick={() => setPanel("cash")}>Cash in or out</Button><Button onClick={() => setPanel("close")}>Close till</Button></div>
                </div>
                {open.moves.length > 0 && (
                  <ul className="mt-6 divide-y divide-line/70 border-t border-line">
                    {open.moves.map((m) => <li key={m.id} className="flex items-center justify-between gap-4 py-3 text-sm"><span><b>{m.reason}</b><span className="block text-[13px] text-muted">{m.by}, {clock(m.at)}</span></span><span className="font-semibold tabular-nums">{m.amountPaise > 0 ? "+" : "−"}{formatPaise(Math.abs(m.amountPaise))}</span></li>)}
                  </ul>
                )}
              </section>
            ) : <OpenTill branchId={branch.id} onDone={() => done("The till is open.")} />}
            <Card title="Earlier shifts" flush>
              <Table label="Earlier shifts" rows={past} empty={<Empty title="No shifts yet">Each time you close the till, it is kept here.</Empty>}
                columns={[
                  { key: "closedAt", label: "Closed", cell: (s) => stamp(s.closedAt) },
                  { key: "closedBy", label: "By" },
                  { key: "note", label: "Note", phone: false, className: "max-w-[260px] text-muted" },
                  { key: "counted", label: "Counted", cell: (s) => <span className="tabular-nums">{formatPaise(s.countedPaise)}</span> },
                  { key: "gap", label: "Difference", end: true, cell: (s) => gap(s.variancePaise) },
                ]} />
            </Card>
            <CloseTill open={panel === "close"} shift={open} branchId={branch.id} onClose={() => setPanel("")} onDone={done} />
            <MoveCash open={panel === "cash"} branchId={branch.id} onClose={() => setPanel("")} onDone={done} />
          </div>
        )}
      </Loaded>
      {note}
    </>
  );
}
