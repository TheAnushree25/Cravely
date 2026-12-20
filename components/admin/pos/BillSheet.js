"use client";

import { useState } from "react";
import { Button, Empty, Field, Input, Panel, Problem } from "@/components/console/kit";
import Icon from "@/components/console/Icon";
import { formatINR } from "@/lib/menu";

const Step = ({ icon, label, ...rest }) => <button type="button" aria-label={label} className="grid h-9 w-9 place-items-center rounded-full bg-canvas text-ink transition-colors hover:bg-line/70 disabled:opacity-40" {...rest}><Icon name={icon} size={16} /></button>;

function Line({ line, view, onQty }) {
  const unit = view?.unit || line.unit, problem = view?.problem;
  return (
    <li className={`flex items-start gap-3 py-3 ${problem ? "-mx-3 rounded-xl bg-error-tint px-3" : ""}`}>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold leading-snug">{line.name}</p>
        <p className="mt-0.5 text-[13px] text-muted">{problem ? <span className="font-semibold text-error">{problem}</span> : [line.size !== "Regular" && line.size, line.milk, formatINR(unit)].filter(Boolean).join(" · ")}</p>
      </div>
      {problem ? <Button small tone="plain" onClick={() => onQty(0)}>Take off</Button> : (
        <div className="flex items-center gap-1.5">
          <Step icon={line.qty === 1 ? "trash" : "minus"} label={`One ${line.name} less`} onClick={() => onQty(line.qty - 1)} />
          <span className="w-6 text-center font-bold tabular-nums">{line.qty}</span>
          <Step icon="plus" label={`One more ${line.name}`} disabled={line.qty >= 50} onClick={() => onQty(line.qty + 1)} />
          <span className="w-16 text-right text-[15px] font-semibold tabular-nums">{formatINR(unit * line.qty)}</span>
        </div>
      )}
    </li>
  );
}

function Discount({ open, bill, view, limit, onChange, onClose }) {
  const [pct, setPct] = useState(""), [code, setCode] = useState("");
  const save = (next) => { onChange({ discountPct: 0, discountCode: "", ...next }); setPct(""); setCode(""); onClose(); };
  return (
    <Panel small open={open} onClose={onClose} title="Discount" footer={<>{(bill.discountPct || bill.discountCode) && <Button tone="plain" onClick={() => save({})}>Take it off</Button>}<Button disabled={!pct && !code.trim()} onClick={() => save(code.trim() ? { discountCode: code.trim().toUpperCase() } : { discountPct: Number(pct) })}>Use it</Button></>}>
      <div role="group" aria-label="Percent off" className="grid grid-cols-4 gap-2">
        {[5, 10, 15, 20].map((p) => <button key={p} type="button" onClick={() => save({ discountPct: p })} className={`min-h-14 rounded-2xl font-serif text-xl font-medium transition-colors ${view && bill.discountPct === p ? "bg-brand-tint text-brand-dark ring-2 ring-inset ring-brand" : "bg-canvas hover:bg-line/50"}`}>{p}%</button>)}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label="Another percent" hint={limit < 100 ? `Above ${limit}% a manager approves.` : undefined}><Input inputMode="numeric" value={pct} onChange={(e) => { setCode(""); setPct(e.target.value.replace(/\D/g, "").slice(0, 3)); }} /></Field>
        <Field label="Offer code"><Input autoCapitalize="characters" value={code} onChange={(e) => { setPct(""); setCode(e.target.value); }} /></Field>
      </div>
    </Panel>
  );
}

function Guest({ open, bill, view, onChange, onClose }) {
  const [phone, setPhone] = useState(bill.customerPhone);
  return (
    <Panel small open={open} onClose={onClose} title="Guest" note="Their points and receipt go to this number." footer={<>{bill.customerPhone && <Button tone="plain" onClick={() => { setPhone(""); onChange({ customerPhone: "" }); onClose(); }}>Remove</Button>}<Button disabled={phone.replace(/\D/g, "").length < 10} onClick={() => { onChange({ customerPhone: phone }); onClose(); }}>Add guest</Button></>}>
      <Field label="Mobile number" error={view?.customerError}><Input type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
    </Panel>
  );
}

const Extra = ({ label, value, onClick, bad }) => (
  <button type="button" onClick={onClick} className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm">
    <span className="font-semibold text-brand-dark">{label}</span><span className={bad ? "font-semibold text-error" : "text-muted"}>{value}</span>
  </button>
);

// The bill being made: what is on it, what comes off, and one button to charge it.
export default function BillSheet({ bill, view, limit, stale, error, onQty, onChange, onCharge, onClear }) {
  const [asking, setAsking] = useState("");
  const count = bill.lines.reduce((n, l) => n + l.qty, 0);
  if (!count) return <Empty title="The bill is empty">Tap an item to start.</Empty>;
  const bad = view?.lines.some((l) => l.problem) || !!view?.codeError;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between px-5 pt-5"><h2 className="text-[22px] font-medium">Bill <span className="font-sans text-sm font-normal text-muted">{count} item{count === 1 ? "" : "s"}</span></h2><Button small tone="quiet" onClick={onClear}>Clear</Button></div>
      <ul className="min-h-0 flex-1 divide-y divide-line/60 overflow-y-auto px-5 py-1">
        {bill.lines.map((l, i) => <Line key={l.key} line={l} view={view?.lines[i]?.id === l.id ? view.lines[i] : null} onQty={(qty) => onQty(l.key, qty)} />)}
      </ul>
      <div className="border-t border-line px-5 pb-5 pt-2">
        <Extra label={bill.discountPct || bill.discountCode ? "Discount" : "Add a discount"} value={view?.codeError || (view?.discount ? `${bill.discountCode || `${bill.discountPct}%`}  −${formatINR(view.discount)}` : "")} bad={!!view?.codeError} onClick={() => setAsking("discount")} />
        <Extra label={view?.customer ? view.customer.name : "Add the guest"} value={view?.customer ? `${view.customer.points} points` : view?.customerError || ""} bad={!!view?.customerError} onClick={() => setAsking("guest")} />
        {error && <Problem error={error} className="mt-2" />}
        <div className={`mt-2 transition-opacity ${stale ? "opacity-40" : ""}`}>
          <p className="flex justify-between text-sm text-muted"><span>Tax</span><span className="tabular-nums">{formatINR(view?.tax || 0)}</span></p>
          <p className="mt-1 flex items-baseline justify-between"><span className="font-bold">Total</span><span className="font-serif text-[34px] font-medium leading-none tracking-tight tabular-nums">{formatINR(view?.total || 0)}</span></p>
        </div>
        <Button className="mt-4 w-full !min-h-[54px] text-base" disabled={stale || !view || bad} onClick={onCharge}>{view && !stale ? `Charge ${formatINR(view.total)}` : "One moment…"}</Button>
      </div>
      <Discount open={asking === "discount"} bill={bill} view={view} limit={limit} onChange={onChange} onClose={() => setAsking("")} />
      <Guest key={bill.customerPhone} open={asking === "guest"} bill={bill} view={view} onChange={onChange} onClose={() => setAsking("")} />
    </div>
  );
}
