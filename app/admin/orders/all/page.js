"use client";

import { useEffect, useState } from "react";
import OrderPanel from "@/components/admin/orders/OrderPanel";
import { stateOf } from "@/components/admin/orders/words";
import { queryString, send, useAction, useApi, useSettled } from "@/components/console/api";
import { Button, Card, Empty, Field, Input, Loaded, More, PageHead, Pill, Problem, Table, Tabs } from "@/components/console/kit";
import { useOutlet } from "@/components/console/outlet";
import { formatINR } from "@/lib/menu";
import { stamp, todayIst } from "@/modules/shared/time";

export default function PastOrders() {
  const [branchId, picker] = useOutlet({ all: true });
  const [openId, setOpen] = useState(null);
  useEffect(() => setOpen(new URLSearchParams(window.location.search).get("order")), []);
  const [view, setView] = useState("all");
  const [q, setQ] = useState("");
  const [days, setDays] = useState({ from: "", to: "" });
  const words = useSettled(q);
  const fields = queryString({ branchId, view, q: words, ...days });
  const list = useApi(branchId === null ? null : `/api/admin/orders${fields}`);
  const [more, setMore] = useState([]);
  const { busy, error, run } = useAction();
  useEffect(() => setMore([]), [fields]);
  const next = more.length ? more[more.length - 1].next : list.data?.next;
  const rows = [...(list.data?.orders || []), ...more.flatMap((m) => m.orders)];
  const load = () => run(async () => { const page = await send(`/api/admin/orders${queryString({ branchId, view, q: words, ...days, cursor: next })}`, { method: "GET" }); setMore((m) => [...m, page]); });

  return (
    <>
      <PageHead title="Past orders">{picker}</PageHead>
      <div className="flex flex-wrap items-center gap-3">
        <Input type="search" aria-label="Find an order" placeholder="Order number, bill, guest or phone" value={q} onChange={(e) => setQ(e.target.value)} className="sm:!w-80" />
        <Tabs label="Which orders" value={view} onChange={setView} items={[{ id: "all", label: "All" }, { id: "open", label: "Open" }, { id: "done", label: "Done" }, { id: "cancelled", label: "Cancelled" }]} />
      </div>
      <div className="mt-1">
        <More label="Choose days">
          <div className="grid max-w-md grid-cols-2 gap-3">
            <Field label="From"><Input type="date" max={todayIst()} value={days.from} onChange={(e) => setDays({ ...days, from: e.target.value })} /></Field>
            <Field label="Until"><Input type="date" max={todayIst()} value={days.to} onChange={(e) => setDays({ ...days, to: e.target.value })} /></Field>
          </div>
        </More>
      </div>
      <div className="mt-3 space-y-4">
        <Loaded of={list}>
          {() => (
            <Card flush>
              <Table label="Orders" rows={rows} onOpen={(o) => setOpen(o.id)} empty={<Empty title={words ? "No order matches" : "No orders yet"}>{words ? "Try the order number, or the last digits of the phone number." : "Every order you take ends up here."}</Empty>}
                columns={[
                  { key: "no", label: "Order" },
                  { key: "who", label: "Guest", cell: (o) => o.guest || <span className="text-muted">Walk-in</span> },
                  { key: "items", label: "Items", phone: false, className: "max-w-[260px] truncate text-muted" },
                  { key: "at", label: "When", cell: (o) => <span className="text-muted">{stamp(o.at)}</span> },
                  { key: "state", label: "", cell: (o) => <Pill tone={stateOf(o).tone}>{stateOf(o).label}</Pill> },
                  { key: "total", label: "Total", end: true, cell: (o) => <b className={o.voided || o.status === "cancelled" ? "text-muted line-through" : ""}>{formatINR(o.total)}</b> },
                ]} />
            </Card>
          )}
        </Loaded>
        {error && <Problem error={error} />}
        {next && <div className="text-center"><Button tone="plain" busy={busy} busyText="Loading…" onClick={load}>Show more</Button></div>}
      </div>
      <OrderPanel id={openId} onClose={() => setOpen(null)} onChange={list.reload} />
    </>
  );
}
