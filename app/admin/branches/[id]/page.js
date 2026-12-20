"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { send, useAction, useApi } from "@/components/console/api";
import { Button, Card, Check, Confirm, Empty, Field, Figure, Input, Loaded, Loading, More, PageHead, Panel, Pill, Problem, Select, Table, Tabs, useNote } from "@/components/console/kit";
import { useCan, useMe } from "@/components/console/Shell";
import { CARDS, PAPER } from "@/modules/branches/print";
import { DAY_NAMES, outletStatus } from "@/modules/branches/rules";
import { averageText } from "@/modules/reporting/periods";
import { formatPaise } from "@/modules/shared/money";
import { addMinutes, ago, istInstant, istParts, parseClock } from "@/modules/shared/time";
import { SaveBar, useForm } from "../../settings/form";

const TABS = [{ id: "overview", label: "Overview" }, { id: "hours", label: "Hours" }, { id: "settings", label: "Settings" }];
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/* ------------------------------ Open, pause, close ------------------------------ */
const LENGTHS = [["15", "15 minutes"], ["30", "30 minutes"], ["60", "1 hour"], ["120", "2 hours"], ["time", "Until a time I choose"], ["closed", "Until I open it again"]];

// The date field shows the café's own clock, whatever the laptop is set to.
const fieldTime = (at) => {
  const { dateStr, minutes } = istParts(at);
  return `${dateStr}T${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
};
const instant = (value) => istInstant(value.slice(0, 10), parseClock(value.slice(11, 16)));

function StopOrders({ outlet, onClose, onStop }) {
  const [length, setLength] = useState("30");
  const [until, setUntil] = useState(fieldTime(addMinutes(new Date(), 180)));
  const act = useAction();
  const stop = (e) => {
    e.preventDefault();
    act.run(() => onStop(length === "closed" ? { status: "closed" } : { status: "paused", ...(length === "time" ? { pausedUntil: instant(until) } : { minutes: Number(length) }) }));
  };
  return (
    <Panel small open onClose={onClose} title="Stop taking orders?"
      footer={<><Button tone="plain" onClick={onClose}>Cancel</Button><Button type="submit" form="stop" busy={act.busy}>{length === "closed" ? "Close outlet" : "Pause orders"}</Button></>}>
      <form id="stop" onSubmit={stop} className="space-y-4">
        <p className="text-sm leading-relaxed">Guests can still see the menu.{outlet.openOrders > 0 && ` ${count(outlet.openOrders, "order is", "orders are")} still open and will go on as usual.`}</p>
        <Field label="For how long"><Select value={length} onChange={(e) => setLength(e.target.value)}>{LENGTHS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</Select></Field>
        {length === "time" && <Field label="Take orders again at" hint="Up to 7 days from now"><Input type="datetime-local" required value={until} onChange={(e) => setUntil(e.target.value)} /></Field>}
        {act.error && <Problem error={act.error} />}
      </form>
    </Panel>
  );
}

/* ------------------------------ Overview ------------------------------ */
const ORDER = { placed: ["New", "info"], preparing: ["Preparing", "warn"], ready: ["Ready", "good"], completed: ["Done", "calm"], cancelled: ["Cancelled", "bad"] };
const place = (o) => (o.tableLabel ? `Table ${o.tableLabel}` : o.source === "pos" ? "Counter" : "Pickup");
const orderState = (o) => (o.paymentStatus !== "paid" && ["placed", "preparing", "ready"].includes(o.status) ? ["Not paid", "warn"] : ORDER[o.status] || [o.status, "calm"]);

function names(team) {
  if (!team.length) return "Nobody yet";
  const shown = team.slice(0, 3).map((p) => p.name), rest = team.length - shown.length;
  return rest ? `${shown.join(", ")} and ${rest} more` : shown.join(", ");
}

function Overview({ outlet }) {
  const { today, tables } = outlet;
  const writesMenu = useCan("menu.write");
  const links = [
    [`/admin/tables?branchId=${outlet.id}`, "Tables and QR codes", tables.inService + tables.outOfService ? `${count(tables.inService, "table")}${tables.outOfService ? `, ${tables.outOfService} out of service` : ""}` : "No tables yet"],
    writesMenu ? [`/admin/menu?branchId=${outlet.id}`, "Menu and prices", outlet.ownPrices ? `${count(outlet.ownPrices, "price differs", "prices differ")} from the café's` : "Same prices as the whole café"]
      : [`/admin/menu/availability?branchId=${outlet.id}`, "Sold out", "What guests can't order here today"],
    ["/admin/staff", "Team", names(outlet.team)],
  ];
  const latest = (
    <Card flush title="Latest orders" action={<Link href={`/admin/orders/all?branchId=${outlet.id}`} className="text-sm font-bold text-brand-dark hover:underline">All orders</Link>}>
      <Table label="Latest orders" rows={outlet.recent} empty={<Empty title="No orders yet">They show up here as soon as a guest orders.</Empty>}
        columns={[
          { key: "orderNo", label: "Order", cell: (o) => <><span className="font-bold">{o.orderNo || o.invoiceNo || o.id.slice(-6).toUpperCase()}</span><span className="block text-[13px] font-normal text-muted">{ago(o.createdAt)}</span></> },
          { key: "place", label: "Where", cell: place },
          { key: "status", label: "Status", cell: (o) => { const [label, tone] = orderState(o); return <Pill tone={tone}>{label}</Pill>; } },
          { key: "total", label: "Total", end: true, cell: (o) => formatPaise(o.totalPaise ?? o.total * 100) },
        ]} />
    </Card>
  );
  if (outlet.archived) return latest;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-start">
      <div className="grid gap-4 sm:grid-cols-2 sm:gap-6 lg:col-span-2">
        <Figure label="Sales today" value={today.orders ? formatPaise(today.salesPaise) : "None yet"} note={today.orders ? `${count(today.orders, "order")}, ${averageText(today.averagePaise)} on average` : null} />
        <Figure label="Open orders" value={outlet.openOrders} note="To make, hand over or be paid" />
      </div>
      {latest}
      <Card flush title="At this outlet">
        <ul className="mt-2 divide-y divide-line/60 border-t border-line/60">
          {links.map(([href, title, about]) => (
            <li key={title}>
              <Link href={href} className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm transition-colors hover:bg-canvas/60">
                <span className="min-w-0"><span className="block font-bold">{title}</span><span className="block text-[13px] text-muted">{about}</span></span>
                <span aria-hidden className="text-lg leading-none text-muted">›</span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

/* ------------------------------ Hours ------------------------------ */
const readHours = (b) => ({ hours: b.hours, enforceHours: b.enforceHours });

function Hours({ outlet, onSaved, onLatest }) {
  const f = useForm(outlet, readHours, { url: `/api/admin/branches/${outlet.id}`, method: "PATCH", onSaved });
  const { hours } = f.form;
  const set = (day, patch) => f.change({ hours: hours.map((r, i) => (i === day ? { ...r, ...patch } : r)) });
  return (
    <form onSubmit={f.submit} className="max-w-2xl">
      <Card title="Opening hours" action={<Button tone="quiet" small onClick={() => f.change({ hours: hours.map(() => hours[1]) })}>Copy Monday to every day</Button>}>
        <ul className="divide-y divide-line/60">
          {MONDAY_FIRST.map((day) => {
            const r = hours[day], name = DAY_NAMES[day];
            return (
              <li key={day} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1.5">
                <Check label={name} className="w-32" checked={!r.closed} onChange={(e) => set(day, { closed: !e.target.checked })} />
                {r.closed ? <span className="text-sm text-muted">Closed</span> : (
                  <span className="flex items-center gap-2 pb-2 text-sm text-muted sm:pb-0">
                    <Input type="time" required aria-label={`${name} opens at`} value={r.open} onChange={(e) => set(day, { open: e.target.value })} className="!w-auto" />
                    to
                    <Input type="time" required aria-label={`${name} closes at`} value={r.close} onChange={(e) => set(day, { close: e.target.value })} className="!w-auto" />
                    {parseClock(r.close) < parseClock(r.open) && <span className="text-[13px]">next day</span>}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <Check label="Only take orders during these hours" hint="When this is off, guests can order whenever the outlet is open." className="mt-2 border-t border-line/60 pt-4" {...f.tick("enforceHours")} />
      </Card>
      <SaveBar form={f} onLatest={onLatest} />
    </form>
  );
}

/* ------------------------------ Settings ------------------------------ */
function OutletSettings({ outlet, onSaved, onLatest, onArchive }) {
  const fiscal = useCan("branch.fiscal");
  const mayArchive = useCan("branch.create");
  const { cafe: { pos } } = useMe();
  const read = (b) => ({
    name: b.name, phone: b.phone, address: b.address, dineInOn: b.dineInOn, pickupOn: b.pickupOn,
    hands: b.hands, handoffMins: b.handoffMins, print: b.print, ...(fiscal ? { gstin: b.gstin } : {}),
  });
  const f = useForm(outlet, read, { url: `/api/admin/branches/${outlet.id}`, method: "PATCH", onSaved });
  const { print } = f.form;
  const setPrint = (patch) => f.change({ print: { ...print, ...patch } });
  // A switch that is off for the whole café can't be on at one outlet.
  const service = (key, label) => outlet.cafe[key]
    ? <Check label={label} {...f.tick(key)} />
    : <Check label={label} hint="Switched off for the whole café, in Settings." checked={false} disabled readOnly />;
  return (
    <form onSubmit={f.submit} className="max-w-2xl space-y-6">
      <Card title="Details">
        <div className="space-y-4">
          <Field label="Name"><Input {...f.text("name")} required maxLength={80} /></Field>
          <Field label="Phone"><Input type="tel" {...f.text("phone")} maxLength={40} /></Field>
          <Field label="Address"><Input {...f.text("address")} maxLength={240} /></Field>
        </div>
      </Card>
      <Card title="Guests can order">
        {service("dineInOn", "To the table")}
        {service("pickupOn", "For pickup")}
        <More label="Waiting times">
          <Field label="Orders your team makes side by side" hint="We work out from this how long a guest has to wait."><Input type="number" min={1} max={20} required {...f.text("hands")} className="sm:w-40" /></Field>
          <Field label="Minutes to bring an order to the table"><Input type="number" min={0} max={30} required {...f.text("handoffMins")} className="sm:w-40" /></Field>
        </More>
      </Card>
      <Card title="Printing">
        <div className="space-y-4">
          <Field label="Paper width"><Select value={print.paper} onChange={(e) => setPrint({ paper: Number(e.target.value) })}>{Object.entries(PAPER).reverse().map(([mm, label]) => <option key={mm} value={mm}>{label}</option>)}</Select></Field>
          <Field label="Table cards"><Select value={print.card} onChange={(e) => setPrint({ card: e.target.value })}>{Object.entries(CARDS).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}</Select></Field>
          {pos && <Check label="Print the kitchen ticket by itself" hint="As soon as a bill is paid at the till." checked={print.autoKitchen} onChange={(e) => setPrint({ autoKitchen: e.target.checked })} />}
        </div>
      </Card>
      <Card title="Tax">
        {fiscal ? <Field label="GSTIN of this outlet" hint={outlet.cafe.gstin ? `Leave it empty to use the café's, ${outlet.cafe.gstin}.` : "Printed on the bills of this outlet."}><Input {...f.text("gstin")} maxLength={15} className="uppercase" autoComplete="off" /></Field>
          : <p className="text-sm"><span className="font-semibold">GSTIN </span>{outlet.gstin || outlet.cafe.gstin || "Not entered"}<span className="mt-1 block text-[13px] text-muted">Only the owner can change tax details.</span></p>}
      </Card>
      {mayArchive && (
        <More label="Archive this outlet">
          <p className="text-sm text-muted">For a place you have given up. It leaves every list, and its past orders and bills are kept.</p>
          <Button tone="danger" onClick={onArchive}>Archive outlet</Button>
        </More>
      )}
      <SaveBar form={f} onLatest={onLatest} />
    </form>
  );
}

/* ------------------------------ The page ------------------------------ */
function Outlet() {
  const { id } = useParams();
  const router = useRouter();
  const wanted = useSearchParams().get("tab");
  const tab = TABS.some((t) => t.id === wanted) ? wanted : "overview";
  const url = `/api/admin/branches/${id}`;
  // Only the overview follows along by itself, so nobody loses what they are typing.
  const outlet = useApi(url, { every: tab === "overview" ? 60_000 : 0 });
  const mayRestore = useCan("branch.create");
  const [stopping, setStopping] = useState(false);
  const [ask, setAsk] = useState(null);
  const [note, say] = useNote();
  const act = useAction();

  const merge = (next) => outlet.setData((b) => ({ ...b, ...next }));
  const saved = (next) => { merge(next); say("Saved"); };
  async function setStatus(body) {
    merge(await send(`${url}/status`, { body }));
    setStopping(false);
    say(body.status === "open" ? "Taking orders again" : body.status === "closed" ? "The outlet is closed" : "Orders are paused");
  }
  // Archiving and bringing back open the console afresh, because every screen's list of outlets
  // is read once, when it opens. The button stays busy until then.
  const restore = () => act.run(async () => { await send(`${url}/archive`, { method: "DELETE" }); window.location.reload(); await new Promise(() => {}); });
  const archive = (b) => setAsk({
    title: `Archive ${b.name}?`, text: "Guests can't order there any more and it leaves every list. Its past orders and bills are kept, and you can bring it back.",
    yes: "Archive", tone: "danger", work: () => send(`${url}/archive`),
  });

  return (
    <>
      <Loaded of={outlet}>{(b) => {
        const state = outletStatus(b);
        const taking = state.label === "Open" || state.label === "Outside hours";
        return <>
          <PageHead title={b.name} note={state.line} back={{ href: "/admin/branches", label: "Outlets" }}>
            <Pill tone={state.tone}>{state.label}</Pill>
            {b.archived ? mayRestore && <Button busy={act.busy} onClick={restore}>Bring back</Button>
              : taking ? <Button tone="plain" onClick={() => setStopping(true)}>Pause orders</Button>
              : <Button tone={tab === "overview" ? "main" : "plain"} busy={act.busy} onClick={() => act.run(() => setStatus({ status: "open" }))}>Take orders</Button>}
          </PageHead>
          {act.error && <Problem error={act.error} className="mb-4" />}
          {!b.archived && <div className="mb-6"><Tabs label="Show" items={TABS} value={tab} onChange={(t) => router.replace(t === "overview" ? `/admin/branches/${id}` : `/admin/branches/${id}?tab=${t}`, { scroll: false })} /></div>}
          {b.archived || tab === "overview" ? <Overview outlet={b} />
            : tab === "hours" ? <Hours outlet={b} onSaved={saved} onLatest={outlet.reload} />
            : <OutletSettings outlet={b} onSaved={saved} onLatest={outlet.reload} onArchive={() => archive(b)} />}
          {stopping && <StopOrders outlet={b} onClose={() => setStopping(false)} onStop={setStatus} />}
        </>;
      }}</Loaded>
      <Confirm ask={ask} onDone={(yes) => { setAsk(null); if (yes) window.location.assign("/admin/branches"); }} />
      {note}
    </>
  );
}

export default function OutletPage() {
  return <Suspense fallback={<Loading />}><Outlet /></Suspense>;
}
