"use client";

import { useState } from "react";
import { Button, Empty, Field, Input, Panel, Photo, Pill, Problem } from "@/components/console/kit";
import Icon from "@/components/console/Icon";
import { formatINR } from "@/lib/menu";
import { Ways } from "./TakePayment";

const Step = ({ icon, label, ...rest }) => <button type="button" aria-label={label} className="grid h-7 w-7 place-items-center rounded-full bg-white text-ink shadow-[0_1px_2px_rgb(37_30_66/.12)] transition-colors hover:text-brand disabled:opacity-40" {...rest}><Icon name={icon} size={14} /></button>;

function Line({ line, view, picture, onQty }) {
  const unit = view?.unit || line.unit, problem = view?.problem;
  const notes = [line.size !== "Regular" && line.size, line.milk].filter(Boolean);
  return (
    <li className={`flex gap-3 py-2.5 ${problem ? "-mx-2 rounded-2xl bg-error-tint px-2" : ""}`}>
      <Photo src={picture} className="h-12 w-12 rounded-xl" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm font-semibold leading-snug">{line.name}</p>
          <p className="shrink-0 text-sm font-semibold tabular-nums">{formatINR(unit * line.qty)}</p>
        </div>
        {problem ? (
          <div className="mt-1 flex items-center justify-between gap-2"><span className="text-[13px] font-medium text-error">{problem}</span><Button small tone="plain" onClick={() => onQty(0)}>Take off</Button></div>
        ) : (
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-full bg-canvas p-0.5">
              <Step icon={line.qty === 1 ? "trash" : "minus"} label={`One ${line.name} less`} onClick={() => onQty(line.qty - 1)} />
              <span className="min-w-7 text-center text-[13px] font-semibold tabular-nums">x{line.qty}</span>
              <Step icon="plus" label={`One more ${line.name}`} disabled={line.qty >= 50} onClick={() => onQty(line.qty + 1)} />
            </div>
            {notes.map((n) => <Pill key={n} tone="brand">{n}</Pill>)}
          </div>
        )}
      </div>
    </li>
  );
}

function Discount({ open, bill, view, limit, onChange, onClose }) {
  const [pct, setPct] = useState(""), [code, setCode] = useState("");
  const save = (next) => { onChange({ discountPct: 0, discountCode: "", ...next }); setPct(""); setCode(""); onClose(); };
  return (
    <Panel small open={open} onClose={onClose} title="Discount" footer={<>{(bill.discountPct || bill.discountCode) && <Button tone="plain" onClick={() => save({})}>Take it off</Button>}<Button disabled={!pct && !code.trim()} onClick={() => save(code.trim() ? { discountCode: code.trim().toUpperCase() } : { discountPct: Number(pct) })}>Use it</Button></>}>
      <div role="group" aria-label="Percent off" className="grid grid-cols-4 gap-2">
        {[5, 10, 15, 20].map((p) => <button key={p} type="button" onClick={() => save({ discountPct: p })} className={`min-h-14 rounded-2xl text-lg font-semibold transition-colors ${view && bill.discountPct === p ? "bg-brand-tint text-brand-dark ring-[1.5px] ring-inset ring-brand" : "bg-accent-tint hover:bg-accent"}`}>{p}%</button>)}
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

// A small button under the lines: a discount or the guest, with what is set.
const Extra = ({ icon, label, bad, onClick }) => (
  <button type="button" onClick={onClick} className={`flex min-h-10 min-w-0 items-center gap-2 rounded-xl px-3 text-left text-[13px] font-medium transition-colors ${bad ? "bg-error-tint text-error" : "bg-accent-tint text-brand-dark hover:bg-accent"}`}>
    <Icon name={icon} size={16} /><span className="truncate">{label}</span>
  </button>
);

const Row = ({ label, children }) => <div className="flex justify-between gap-3"><dt className="text-muted">{label}</dt><dd className="tabular-nums">{children}</dd></div>;

// The bill being made: what is on it, what comes off, how the guest pays and one button to
// charge it.
export default function BillSheet({ bill, view, limit, stale, error, pictures = {}, way, onWay, onQty, onChange, onCharge, onClear, onRecent }) {
  const [asking, setAsking] = useState("");
  const count = bill.lines.reduce((n, l) => n + l.qty, 0);
  const head = (
    <div className="flex items-center justify-between gap-2 px-5 pt-5">
      <h2 className="text-xl">Bills {count > 0 && <span className="text-sm font-normal text-muted">· {count} item{count === 1 ? "" : "s"}</span>}</h2>
      <div className="-mr-2 flex items-center">
        {onRecent && <Button small tone="quiet" onClick={onRecent}><Icon name="history" size={16} />Recent</Button>}
        {count > 0 && <Button small tone="quiet" onClick={onClear}>Clear</Button>}
      </div>
    </div>
  );
  if (!count) return <div className="flex flex-1 flex-col">{head}<div className="my-auto"><Empty title="The bill is empty">Pick an item and tap Add to bill.</Empty></div></div>;
  const bad = view?.lines.some((l) => l.problem) || !!view?.codeError;
  const off = bill.discountPct || bill.discountCode;
  // Until the first price comes back there is no sum to show: a dash, not a made-up ₹0.
  const sum = (n) => (view ? formatINR(n || 0) : "—");
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {head}
      <ul className="min-h-0 flex-1 overflow-y-auto px-5 py-2">
        {bill.lines.map((l, i) => <Line key={l.key} line={l} picture={pictures[l.id]} view={view?.lines[i]?.id === l.id ? view.lines[i] : null} onQty={(qty) => onQty(l.key, qty)} />)}
      </ul>
      <div className="border-t border-dashed border-line px-5 pb-5 pt-4">
        <div className="grid grid-cols-2 gap-2">
          <Extra icon="tag" bad={!!view?.codeError} label={view?.codeError || (off ? `${bill.discountCode || `${bill.discountPct}%`} off` : "Discount")} onClick={() => setAsking("discount")} />
          <Extra icon="people" bad={!!view?.customerError} label={view?.customer ? `${view.customer.name} · ${view.customer.points} pts` : view?.customerError || "Guest"} onClick={() => setAsking("guest")} />
        </div>
        {error && <Problem error={error} className="mt-3" />}
        <dl className={`mt-4 space-y-1.5 text-sm transition-opacity ${stale ? "opacity-40" : ""}`}>
          <Row label="Subtotal">{sum(view?.subtotal)}</Row>
          {view?.discount > 0 && <Row label="Discount">−{formatINR(view.discount)}</Row>}
          <Row label="Tax">{sum(view?.tax)}</Row>
          <div className="!mt-3 flex items-baseline justify-between gap-3 border-t border-dashed border-line pt-3"><dt className="font-semibold">Total</dt><dd className="text-[22px] font-semibold tabular-nums">{sum(view?.total)}</dd></div>
        </dl>
        <p className="mb-2 mt-5 text-sm font-semibold">Payment method</p>
        <Ways value={way} onChange={onWay} />
        <Button className="mt-4 w-full !min-h-[52px] text-base" disabled={stale || !view || bad} onClick={onCharge}>{view && !stale ? `Charge ${formatINR(view.total)}` : "One moment…"}</Button>
      </div>
      <Discount open={asking === "discount"} bill={bill} view={view} limit={limit} onChange={onChange} onClose={() => setAsking("")} />
      <Guest key={bill.customerPhone} open={asking === "guest"} bill={bill} view={view} onChange={onChange} onClose={() => setAsking("")} />
    </div>
  );
}
