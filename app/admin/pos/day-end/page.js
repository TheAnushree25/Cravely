"use client";

import Link from "next/link";
import { useState } from "react";
import { WAY } from "@/components/admin/orders/words";
import { queryString, send, useApi } from "@/components/console/api";
import { Button, buttonClass, Card, Confirm, Figure, Input, Loaded, PageHead, Pill, useNote } from "@/components/console/kit";
import { useOutlet } from "@/components/console/outlet";
import { formatPaise } from "@/modules/shared/money";
import { addDays, clock, longDay, stamp, todayIst } from "@/modules/shared/time";

const Rows = ({ rows }) => (
  <dl className="space-y-3 text-[15px]">
    {rows.filter(Boolean).map(([label, value, strong]) => <div key={label} className={`flex items-baseline justify-between gap-4 ${strong ? "border-t border-line pt-3 font-bold" : ""}`}><dt>{label}</dt><dd className="tabular-nums">{value}</dd></div>)}
  </dl>
);
const each = (map) => Object.entries(map).map(([way, m]) => [`${WAY[way] || way}, ${m.count}`, formatPaise(m.paise)]);

function Day({ state, onClose }) {
  const s = state.summary, back = [...s.voids, ...s.refunds];
  return (
    <div className="space-y-6">
      {state.after && <p className="rounded-2xl bg-accent-tint px-5 py-4 text-sm"><b>After closing:</b> {[state.after.sales.count && `${state.after.sales.count} more payment${state.after.sales.count === 1 ? "" : "s"}, ${formatPaise(state.after.sales.paise)}`, state.after.backPaise && `${formatPaise(state.after.backPaise)} given back`].filter(Boolean).join(" and ")}. The closed day below stays as it was.</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Figure label="Sales" value={formatPaise(s.sales.paise)} note={`${s.sales.count} bill${s.sales.count === 1 ? "" : "s"}`} />
        <Figure label="Given back" value={formatPaise(s.backPaise)} note={back.length ? `${s.voids.length} void, ${s.refunds.length} refunded` : "Nothing"} />
        <Figure label="Kept" value={formatPaise(s.netPaise)} note={`${formatPaise(s.taxPaise)} of the sales is tax`} />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card title="How guests paid">
          <Rows rows={[...each(s.tenders), s.channels.online.count > 0 && [`Online, ${s.channels.online.count}`, formatPaise(s.channels.online.paise)], ["Together", formatPaise(s.sales.paise), true]]} />
        </Card>
        <Card title="Where they ordered">
          <Rows rows={[[`At the till, ${s.channels.till.count}`, formatPaise(s.channels.till.paise)], [`By phone, paid at the counter, ${s.channels.counter.count}`, formatPaise(s.channels.counter.paise)], [`By phone, paid online, ${s.channels.online.count}`, formatPaise(s.channels.online.paise)], s.unpaid.count > 0 && [`Not paid yet, ${s.unpaid.count}`, formatPaise(s.unpaid.paise)]]} />
        </Card>
        <Card title="Tax and discounts">
          <Rows rows={[["CGST", formatPaise(s.cgstPaise)], ["SGST", formatPaise(s.sgstPaise)], ["Discounts", formatPaise(s.discountPaise)], s.rewardPaise > 0 && ["Points and app rewards", formatPaise(s.rewardPaise)], s.invoices && ["Bills", s.invoices.first === s.invoices.last ? s.invoices.first : `${s.invoices.first} to ${s.invoices.last}`]]} />
        </Card>
        <Card title="Cash drawer" action={<Link href="/admin/pos/shift" className="text-sm font-bold text-brand-dark hover:underline">Shifts</Link>}>
          {s.shifts.length ? (
            <ul className="space-y-3 text-[15px]">{s.shifts.map((x) => <li key={x.id} className="flex items-center justify-between gap-4"><span>{clock(x.openedAt)} to {x.closedAt ? clock(x.closedAt) : "now"}<span className="block text-[13px] text-muted">{x.closedBy || x.openedBy}{x.note ? `: ${x.note}` : ""}</span></span>{x.closedAt ? <Pill tone={x.variancePaise ? "bad" : "good"}>{x.variancePaise ? `${formatPaise(Math.abs(x.variancePaise))} ${x.variancePaise < 0 ? "short" : "over"}` : "Exact"}</Pill> : <Pill tone="warn">Still open</Pill>}</li>)}</ul>
          ) : <p className="text-sm text-muted">The till wasn&apos;t opened this day.</p>}
        </Card>
      </div>
      {back.length > 0 && (
        <Card title="Given back">
          <ul className="divide-y divide-line/70 text-[15px]">{back.map((b, i) => <li key={i} className="flex items-baseline justify-between gap-4 py-3 first:pt-0 last:pb-0"><span><b>{b.no}</b> {b.reason}<span className="block text-[13px] text-muted">{b.by}{b.approvedBy ? `, approved by ${b.approvedBy}` : ""} ({WAY[b.method] || b.method})</span></span><span className="tabular-nums">{formatPaise(b.paise)}</span></li>)}</ul>
        </Card>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted">{state.closed ? `Closed by ${state.closed.by}, ${stamp(state.closed.at)}` : state.shiftOpen ? "Close the till first, then the day." : "Closing the day freezes these numbers."}</p>
        <div className="flex gap-2">
          <a className={buttonClass(state.closed ? "main" : "plain")} href={`/print/day/${state.branch.id}/${state.date}`} target="_blank" rel="noreferrer">Print report</a>
          {!state.closed && <Button disabled={state.shiftOpen} onClick={onClose}>Close the day</Button>}
        </div>
      </div>
    </div>
  );
}

export default function DayClose() {
  const [branchId, picker] = useOutlet();
  const [date, setDate] = useState(todayIst());
  const day = useApi(branchId ? `/api/pos/day-end${queryString({ branchId, date })}` : null);
  const [ask, setAsk] = useState(null);
  const [note, say] = useNote();
  const today = todayIst();
  const close = () => setAsk({
    title: "Close this day?", yes: "Close the day", text: `${longDay(`${date}T12:00:00+05:30`)} will be frozen and can't be opened again. Anything you change later is shown separately.`,
    work: async () => { await send("/api/pos/day-end/close", { body: { branchId, date } }); },
  });
  return (
    <>
      <PageHead title="Day close" note={longDay(`${date}T12:00:00+05:30`)}>
        {picker}
        <Button tone="plain" aria-label="The day before" onClick={() => setDate(addDays(date, -1))}>←</Button>
        <Input type="date" aria-label="Day" max={today} value={date} onChange={(e) => e.target.value >= "2000" && e.target.value <= today && setDate(e.target.value)} className="!w-auto" />
        <Button tone="plain" aria-label="The day after" disabled={date >= today} onClick={() => setDate(addDays(date, 1))}>→</Button>
      </PageHead>
      <Loaded of={day}>{(state) => <Day state={state} onClose={close} />}</Loaded>
      <Confirm ask={ask} onDone={(yes) => { setAsk(null); if (yes) { say("The day is closed."); day.reload(); } }} />
      {note}
    </>
  );
}
