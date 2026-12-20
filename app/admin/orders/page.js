"use client";

import { useEffect, useState } from "react";
import CollectPayment from "@/components/admin/orders/CollectPayment";
import OrderPanel from "@/components/admin/orders/OrderPanel";
import Refunds from "@/components/admin/orders/Refunds";
import { numberOf, placeOf, STATE } from "@/components/admin/orders/words";
import { queryString, send, useAction, useApi } from "@/components/console/api";
import { Button, Empty, LinkButton, Loaded, PageHead, Pill, Problem, Tabs, useNote } from "@/components/console/kit";
import { useNow, useOutlet } from "@/components/console/outlet";
import { useCan } from "@/components/console/Shell";
import { formatINR } from "@/lib/menu";
import { ago } from "@/modules/shared/time";

const NEXT = { placed: { to: "preparing", label: "Start making" }, preparing: { to: "ready", label: "It's ready" }, ready: { to: "completed", label: "Handed over" } };

function Order({ o, now, showOutlet, busy, onOpen, onCollect, onStep }) {
  const paid = o.paymentStatus === "paid", next = NEXT[o.status];
  return (
    <li className="sheet fade-up flex flex-col p-5">
      <button type="button" onClick={onOpen} className="group text-left">
        <span className="flex items-start justify-between gap-3">
          <span className="font-serif text-[26px] font-medium leading-none tracking-tight group-hover:underline">{numberOf(o)}</span>
          <Pill tone={paid ? STATE[o.status].tone : "brand"}>{paid ? STATE[o.status].label : "To pay"}</Pill>
        </span>
        <span className="mt-2 block text-sm text-muted">{[placeOf(o), o.guest, showOutlet && o.branch?.name, ago(o.createdAt, now)].filter(Boolean).join(" · ")}</span>
      </button>
      <ul className="mt-4 flex-1 space-y-1 text-[15px]">
        {o.items.slice(0, 4).map((i) => <li key={i.id} className="flex gap-2.5"><span className="w-5 font-bold tabular-nums text-brand">{i.qty}</span><span className="min-w-0 truncate">{i.name}</span></li>)}
        {o.items.length > 4 && <li className="pl-[30px] text-sm text-muted">and {o.items.length - 4} more</li>}
      </ul>
      <div className="mt-5 flex items-center justify-between gap-3">
        <span className="text-lg font-bold tabular-nums">{formatINR(o.total)}</span>
        {paid ? <Button tone="plain" disabled={busy} onClick={() => onStep(next.to)}>{next.label}</Button> : <Button onClick={onCollect}>Take payment</Button>}
      </div>
    </li>
  );
}

export default function LiveOrders() {
  const [branchId, picker] = useOutlet({ all: true });
  const board = useApi(branchId === null ? null : `/api/admin/orders/board${queryString({ branchId })}`, { every: 5000 });
  const [view, setView] = useState("all");
  const [openId, setOpen] = useState(null);
  const [collecting, setCollecting] = useState(null);
  const { busy, error, run } = useAction();
  const [note, say] = useNote();
  const now = useNow();
  useEffect(() => { const asked = new URLSearchParams(window.location.search).get("view"); if (["pay", "kitchen", "ready", "refunds"].includes(asked)) setView(asked); }, []);
  const refunds = useCan("orders.refund"), till = useCan("till.run");

  const b = board.data || { awaitingPayment: [], placed: [], preparing: [], ready: [] };
  const lists = { pay: b.awaitingPayment, kitchen: [...b.placed, ...b.preparing], ready: b.ready };
  const shown = view === "all" ? [...lists.ready, ...lists.pay, ...lists.kitchen] : lists[view] || [];
  const count = lists.pay.length + lists.kitchen.length + lists.ready.length;
  const step = (o, to) => run(async () => { try { await send(`/api/orders/${o.id}`, { method: "PATCH", body: { status: to, version: o.version } }); } finally { await board.reload(); } });

  return (
    <>
      <PageHead title="Live orders" note={board.data ? (count ? `${count} open right now` : "Everything is served") : ""}>{picker}</PageHead>
      <Tabs label="Orders" value={view} onChange={setView} items={[
        { id: "all", label: "All", count }, { id: "pay", label: "To pay", count: lists.pay.length }, { id: "kitchen", label: "In the kitchen", count: lists.kitchen.length }, { id: "ready", label: "Ready", count: lists.ready.length },
        ...(refunds ? [{ id: "refunds", label: "Refunds" }] : []),
      ]} />
      <div className="mt-6 space-y-4">
        {error && <Problem error={error} />}
        {view === "refunds" ? <Refunds branchId={branchId} onChange={say} /> : (
          <Loaded of={board}>
            {() => shown.length ? (
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {shown.map((o) => <Order key={o.id} o={o} now={now} showOutlet={!branchId && !!picker} busy={busy} onOpen={() => setOpen(o.id)} onCollect={() => setCollecting({ id: o.id, no: numberOf(o), total: o.total })} onStep={(to) => step(o, to)} />)}
              </ul>
            ) : <div className="sheet"><Empty title={view === "pay" ? "Nobody has to pay" : "No open orders"} action={till && <LinkButton href="/admin/pos" tone="plain">Go to the till</LinkButton>}>New orders from phones and the till show up here by themselves.</Empty></div>}
          </Loaded>
        )}
      </div>
      <OrderPanel id={openId} onClose={() => setOpen(null)} onChange={board.reload} />
      <CollectPayment order={collecting} onClose={() => setCollecting(null)} onDone={(text) => { setCollecting(null); say(text); board.reload(); }} />
      {note}
    </>
  );
}
