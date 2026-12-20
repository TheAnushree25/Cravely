"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { formatINR } from "@/lib/menu";
import AppShell from "@/components/AppShell";
import { Help, Icon, Loading, primary, secondary } from "@/components/diner/table/TableFrame";
import { useOrder } from "@/components/diner/table/useOrder";

const time = value => new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function Arrival({ snap }) {
  const now = Date.parse(snap.serverNow);
  const minutes = value => Math.max(0, Math.ceil((Date.parse(value) - now) / 60000));
  const low = minutes(snap.etaLowAt);
  const high = minutes(snap.etaHighAt);
  if (!snap.etaHighAt || !snap.etaLowAt) return <p>Waiting for a kitchen estimate.</p>;
  if (snap.overdue || !high) return <p>This is taking a little longer. Please check with the team.</p>;
  return <>
    <div className="mb-1 flex items-center gap-2 text-sm font-medium"><Icon name="clock" />Estimated {snap.table ? "arrival" : "pickup"}</div>
    <div className="font-serif text-[2.4rem] font-semibold leading-tight tabular-nums">{low === high ? high : low ? low + "–" + high : "Under " + high} min</div>
    <p className="mt-1 text-sm tabular-nums">{time(snap.etaLowAt)} – {time(snap.etaHighAt)}</p>
  </>;
}

export default function OrderTrackPage() {
  const { id } = useParams();
  const { snap, connection, retry } = useOrder(id);
  if (connection === "denied") return <Help title="Order unavailable" message="Open the order on the phone you ordered from, or find it with your mobile number." />;
  if (!snap && connection === "offline") return <Help title="Can’t load your order" message="Check your connection and try again." retry={retry} />;
  if (!snap) return <Loading label="Checking your order…" />;
  const cancelled = snap.status === "cancelled";
  const done = snap.status === "completed";
  const pending = snap.paymentStatus !== "paid" && !cancelled;
  const online = snap.payment === "online";
  const stale = ["offline", "reconnecting"].includes(connection);
  const steps = cancelled ? snap.steps.map(s => s.name) : ["placed", "paid", "preparing", "ready", "completed"];
  const titles = { placed: "Order received", paid: "Payment confirmed", preparing: "Preparing", ready: snap.table ? "Ready in the kitchen" : "Ready for pickup", completed: snap.table ? "Served" : "Collected", cancelled: "Cancelled" };
  const headline = pending ? online ? "Payment pending" : "Pay at the counter" : snap.status === "placed" ? "In the queue" : snap.status === "ready" && snap.table ? "On its way" : titles[snap.status];
  return <AppShell nav={false}>
    <main className="table-flow px-5 pt-6 [overflow-wrap:anywhere]">
      <div className="flex items-center justify-between gap-3 text-sm">
        <Link className="flex min-h-11 items-center gap-1.5 font-semibold" href={snap.table ? "/table" : "/menu"}><Icon name="pin" size={18} />{snap.table ? "Table " + snap.table : "Pickup"}</Link>
        <span className="text-right text-muted">{snap.branch}</span>
      </div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">Order {snap.orderNo || id.slice(-6)}</p>
        {!done && !cancelled && !stale && <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-900"><span className="h-2 w-2 rounded-full bg-emerald-700" />{connection === "live" ? "Live" : "Auto-updating"}</span>}
      </div>
      <h1 aria-live="polite" className="mb-5 mt-2 text-4xl font-semibold leading-tight">{headline}</h1>
      {stale && <p role="status" className="mb-4 rounded-xl bg-error-tint px-4 text-sm text-error">Updates paused. Last checked {time(snap.serverNow)}. <button onClick={retry} className="min-h-11 underline">Retry</button></p>}
      {pending ? <div className="rounded-2xl bg-accent-tint p-5">
        <p className="mb-2 text-3xl font-bold tabular-nums">{formatINR(snap.total)}</p>
        {online ? <Link className={secondary} href={`/checkout/pay/${id}`}>Check payment</Link> :
          <p className="text-sm leading-relaxed">Show <strong>{snap.orderNo}</strong> at the counter. Once you pay, the kitchen will start and your estimate will appear here.</p>}
      </div> : cancelled ? <p>Please ask the team about any payment already made.</p> :
        done ? <p>Enjoy your order. Thank you for visiting!</p> :
        snap.status === "ready" && !snap.table ? <p>Show your order number at the counter.</p> :
        !stale && <div className="table-primary rounded-2xl p-5"><Arrival snap={snap} /></div>}
      <ol className="my-7" aria-label="Order progress">
        {steps.map((name, index) => {
          const at = snap.steps.find(s => s.name === name)?.at;
          const current = snap.steps.at(-1)?.name === name;
          return <li key={name} aria-current={current ? "step" : undefined} className="relative flex min-h-12 items-center gap-3 text-sm">
            {index < steps.length - 1 && <span className="absolute left-[13px] top-1/2 h-full w-0.5 bg-line" />}
            <span className={`relative grid h-7 w-7 shrink-0 place-items-center rounded-full ${at ? "bg-ink text-white" : "border border-line bg-white text-muted"}`}>{at ? <Icon name="check" size={16} /> : index + 1}</span>
            <span className={at ? "font-semibold" : "text-muted"}>{titles[name]}</span>
            {at && <time className="ml-auto whitespace-nowrap text-xs tabular-nums text-muted">{time(at)}</time>}
          </li>;
        })}
      </ol>
      <details className="mb-5 border-y border-line py-2">
        <summary className="cursor-pointer py-3 text-sm font-semibold">Order details · {formatINR(snap.total)}</summary>
        {snap.items?.map((line, i) => <p key={i} className="pb-2 text-sm">{line.qty} × {[line.name, line.size, line.milk].filter(Boolean).join(" · ")}</p>)}
        <Link className={secondary} href={`/order/${id}/receipt`}>View receipt</Link>
      </details>
      {done && <Link className={primary} href={`/feedback?orderId=${id}`}>How was your order?</Link>}
      <Link className={secondary} href="/menu">Back to menu <Icon name="arrow" /></Link>
    </main>
  </AppShell>;
}
