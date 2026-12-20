"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { queryString, send, useSettled } from "@/components/console/api";
import Icon from "@/components/console/Icon";
import { Button, Empty, LinkButton, Loading, Pill, Problem } from "@/components/console/kit";
import { formatPaise } from "@/modules/shared/money";
import { clock, friendlyDay } from "@/modules/shared/time";
import OrderFilters, { NO_FILTERS } from "./OrderFilters";
import ReorderReview from "./ReorderReview";

function pillOf(o) {
  if (o.status === "cancelled") return ["calm", "Cancelled"];
  if (o.status === "completed") return null;
  if (!o.paid) return ["warn", "Not paid"];
  return o.status === "ready" ? ["good", "Ready"] : ["info", "In progress"];
}
const way = "inline-flex min-h-11 items-center font-semibold underline underline-offset-4";

function Order({ order: o, onAgain }) {
  const pill = pillOf(o);
  return (
    <li>
      <details className="group py-4 text-[15px]">
        <summary className="flex cursor-pointer list-none items-start justify-between gap-4 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <span className="block font-semibold">{friendlyDay(o.placedAt)}, {clock(o.placedAt)}</span>
            <span className="block text-[13px] text-muted">{[o.place, o.branch].filter(Boolean).join(" · ")}</span>
            <span className="mt-1 block truncate group-open:whitespace-normal">{o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}</span>
          </span>
          <span className="shrink-0 text-right">
            <span className="flex items-center gap-1.5 tabular-nums">{formatPaise(o.totalPaise)}<Icon name="down" size={16} className="text-muted transition-transform duration-150 group-open:rotate-180" /></span>
            {pill && <span className="mt-1.5 block"><Pill tone={pill[0]}>{pill[1]}</Pill></span>}
          </span>
        </summary>
        <div className="mt-3 flex flex-wrap items-center gap-x-6">
          {o.canReorder && <Button tone="plain" className="rounded-full" onClick={() => onAgain(o)}>Order again</Button>}
          <Link className={way} href={`/order/${o.id}`}>{pill && o.status !== "cancelled" ? "Follow it" : "Details"}</Link>
          <Link className={way} href={`/order/${o.id}/receipt`}>{o.paid ? "Receipt" : "Summary"}</Link>
          {(o.rating || o.status === "completed") && <Link className={way} href={`/feedback?orderId=${o.id}`}>{o.rating ? `You gave ${o.rating} of 5` : "Rate it"}</Link>}
        </div>
      </details>
    </li>
  );
}

// The list as it was left, so coming back from an order finds it at the same place.
let kept = { key: null };

export default function OrdersView() {
  const params = useSearchParams();
  const [filters, setFilters] = useState(() => Object.fromEntries(Object.keys(NO_FILTERS).map((k) => [k, params.get(k) || ""])));
  const q = useSettled(filters.q.trim());
  const key = queryString({ ...filters, q });
  const [list, setList] = useState(() => (kept.key === key ? kept : null));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(null);
  const turn = useRef(0);

  const show = useCallback((next) => { kept = next; setList(next); }, []);
  const load = useCallback(async (cursor) => {
    const mine = ++turn.current;
    setBusy(true); setError("");
    try {
      const got = await send(`/api/account/orders${key || "?"}${cursor ? `&cursor=${cursor}` : ""}`, { method: "GET" });
      if (mine !== turn.current) return;
      const before = kept.key === key ? kept : { orders: [] };
      const ids = new Set(got.orders.map((o) => o.id));
      const rest = before.orders.filter((o) => !ids.has(o.id));
      // The first page goes on top of what was already loaded, a later one under it.
      show(cursor ? { key, orders: [...rest, ...got.orders], next: got.next } : { key, orders: [...got.orders, ...rest], next: rest.length ? before.next : got.next });
    } catch (e) { if (mine === turn.current) setError(e.message); }
    if (mine === turn.current) setBusy(false);
  }, [key, show]);
  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname + key);
    load();
  }, [key, load]);

  const shown = list?.key === key ? list : null;
  return (
    <>
      <OrderFilters value={filters} onChange={setFilters} />
      {error && <Problem error={error} retry={() => load()} className="mt-6" />}
      {!shown && !error && <Loading what="Loading your orders" />}
      {shown && (shown.orders.length ? (
        <ul className="mt-3 divide-y divide-line/60">{shown.orders.map((o) => <Order key={o.id} order={o} onAgain={setAgain} />)}</ul>
      ) : key ? <Empty title="No orders match" action={<Button onClick={() => setFilters(NO_FILTERS)}>Show all orders</Button>} />
        : <Empty title="No orders yet" action={<LinkButton href="/menu">Browse the menu</LinkButton>} />)}
      {shown?.next && <div className="mt-6 text-center"><Button tone="plain" busy={busy} busyText="Loading…" onClick={() => load(shown.next)}>Show older orders</Button></div>}
      {again && <ReorderReview order={again} onClose={() => setAgain(null)} />}
    </>
  );
}
