"use client";

import { Suspense, useState } from "react";
import { queryString, send, useAction, useApi } from "@/components/console/api";
import { Button, buttonClass, Card, Empty, Field, Input, Loaded, Loading, PageHead, Panel, Person, Pill, Problem, Select, Table, Tabs, useNote } from "@/components/console/kit";
import { useCan } from "@/components/console/Shell";
import { SORTS } from "@/modules/customers/tiers";
import { formatPaise } from "@/modules/shared/money";
import { ago, shortDay, stamp } from "@/modules/shared/time";
import { useAddress } from "../analytics/parts";
import { Pages, Search, Stars, useRetryKey } from "./parts";

const count = (n, one, more = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : more}`;
const under = "text-[13px] text-muted sm:block";

function List({ data, filtered, clear, onOpen }) {
  return (
    <Card flush>
      <Table label="Customers" rows={data.rows} onOpen={onOpen}
        empty={filtered ? <Empty title="Nobody matches" action={<Button tone="plain" onClick={clear}>Show everyone</Button>}>Try a shorter name or another tier.</Empty>
          : <Empty title="No guests yet">They appear here after their first order.</Empty>}
        columns={[
          { key: "name", label: "Guest", cell: (r) => <Person name={r.name || "Guest"} note={r.phone || r.email} /> },
          { key: "points", label: "Points", cell: (r) => <><span className="tabular-nums">{r.points.toLocaleString("en-IN")}<span className="sm:hidden"> points</span></span> <span className={under}>{r.tier}</span></> },
          { key: "orders", label: "Spent", cell: (r) => <><span className="tabular-nums">{formatPaise(r.spentPaise)}</span> <span className={under}>{count(r.orders, "order")}</span></> },
          { key: "last", label: "Last visit", end: true, cell: (r) => <span className="text-[13px] text-muted">{r.lastAt ? ago(r.lastAt) : "No order yet"}</span> },
        ]} />
    </Card>
  );
}

const Fact = ({ label, value, note }) => (
  <div>
    <dt className="text-[13px] text-muted">{label}</dt>
    <dd className="mt-1 font-serif text-2xl leading-none tabular-nums">{value}</dd>
    {note && <dd className="mt-1.5 text-[13px] text-muted">{note}</dd>}
  </div>
);

const Lines = ({ rows, none, children }) => rows.length
  ? <ul className="divide-y divide-line/60">{rows.map((r) => <li key={r.id} className="flex items-start justify-between gap-4 py-3.5 text-sm">{children(r)}</li>)}</ul>
  : <p className="py-8 text-center text-sm text-muted">{none}</p>;

function Guest({ guest }) {
  const [tab, setTab] = useState("orders");
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        {[guest.phone, guest.email].filter(Boolean).join(" · ") || "No contact details"}
        {!guest.messages && <span className="block">Doesn&apos;t want WhatsApp messages</span>}
      </p>
      <dl className="grid grid-cols-3 gap-4">
        <Fact label="Points" value={guest.points.toLocaleString("en-IN")} note={guest.next ? `${guest.tier}, ${guest.next.toGo} to ${guest.next.name}` : guest.tier} />
        <Fact label="Spent" value={formatPaise(guest.spentPaise)} note={count(guest.orderCount, "order")} />
        <Fact label="Last visit" value={guest.lastAt ? shortDay(guest.lastAt).split(", ").pop() : "None"} note={guest.lastAt && ago(guest.lastAt)} />
      </dl>
      <div>
        <Tabs label="Show" value={tab} onChange={setTab} items={[{ id: "orders", label: "Orders" }, { id: "points", label: "Points" }, { id: "feedback", label: "Feedback" }]} />
        <div className="mt-2">
          {tab === "orders" && (
            <Lines rows={guest.orders} none="No orders yet.">
              {(o) => <><span><span className="font-semibold">{o.number}</span><span className="block text-[13px] text-muted">{[stamp(o.at), o.outlet].filter(Boolean).join(" · ")}</span></span>
                <span className="flex items-center gap-2 tabular-nums">{o.state && <Pill tone={o.state === "Not paid" ? "warn" : "calm"}>{o.state}</Pill>}{formatPaise(o.paise)}</span></>}
            </Lines>
          )}
          {tab === "points" && (
            <>
              <Lines rows={guest.ledger} none="No points yet.">
                {(e) => <><span><span className="font-semibold">{e.what}</span><span className="block text-[13px] text-muted">{[stamp(e.at), e.order].filter(Boolean).join(" · ")}</span></span>
                  <span className="font-semibold tabular-nums">{e.delta > 0 ? "+" : "−"}{Math.abs(e.delta).toLocaleString("en-IN")}</span></>}
              </Lines>
              {guest.hidden > 0 && <p className="pt-3 text-[13px] text-muted">Points from other outlets aren&apos;t listed here.</p>}
            </>
          )}
          {tab === "feedback" && (
            <Lines rows={guest.feedback} none="No feedback yet.">
              {(f) => <div className="min-w-0"><Stars value={f.rating} />{f.comment && <p className="mt-1.5">{f.comment}</p>}{f.reply && <p className="mt-1.5 text-muted">{f.repliedBy}: {f.reply}</p>}<p className="mt-1.5 text-[13px] text-muted">{[stamp(f.at), f.outlet].filter(Boolean).join(" · ")}</p></div>}
            </Lines>
          )}
        </div>
      </div>
    </div>
  );
}

function ChangePoints({ guest, open, onClose, onDone, onStale }) {
  const [form, setForm] = useState({ way: "add", amount: "", reason: "" });
  const act = useAction(), delta = Math.round(Number(form.amount) || 0) * (form.way === "add" ? 1 : -1), after = guest.points + delta;
  const retry = useRetryKey(`${delta}:${form.reason}`);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    act.run(async () => {
      try { onDone(await send(`/api/admin/customers/${guest.id}/points`, { body: { delta, reason: form.reason, seen: guest.points, key: retry.key } })); }
      catch (error) { if (error.status === 409) onStale(); throw error; }
    });
  };
  return (
    <Panel small open={open} onClose={onClose} title="Change points" note={`${guest.name || "This guest"} has ${guest.points.toLocaleString("en-IN")} points.`}
      footer={<Button type="submit" form="points" busy={act.busy} disabled={!delta || after < 0}>Save</Button>}>
      <form id="points" onSubmit={submit} className="space-y-4">
        <Tabs label="Add or take away" value={form.way} onChange={(way) => setForm({ ...form, way })} items={[{ id: "add", label: "Add" }, { id: "take", label: "Take away" }]} />
        <Field label="Points" hint={delta ? (after < 0 ? "That is more than they have." : `They will have ${after.toLocaleString("en-IN")} points.`) : ""}>
          <Input autoFocus inputMode="numeric" type="number" min="1" max="100000" step="1" required value={form.amount} onChange={set("amount")} />
        </Field>
        <Field label="Reason"><Input required minLength={3} maxLength={120} placeholder="Late order on Sunday" value={form.reason} onChange={set("reason")} /></Field>
        <Problem error={act.error} />
      </form>
    </Panel>
  );
}

function Customers() {
  const [{ open = "", ...filters }, set] = useAddress();
  const [note, say] = useNote();
  const [changing, setChanging] = useState(false), [round, setRound] = useState(0);
  const mayExport = useCan("customers.export"), mayChange = useCan("customers.points");
  const list = useApi(`/api/admin/customers${queryString(filters)}`);
  const guest = useApi(open ? `/api/admin/customers/${open}` : null);
  const shown = guest.data?.id === open ? guest.data : null, row = list.data?.rows.find((r) => r.id === open);
  return (
    <>
      <PageHead title="Customers" note={list.data ? count(list.data.found, "guest") : "\u00a0"}>
        {mayExport && <a href={`/api/admin/customers/export${queryString({ ...filters, page: "" })}`} download className={buttonClass("plain")}>Download</a>}
      </PageHead>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <Search aria-label="Search guests" placeholder={mayExport ? "Name, phone or email" : "Name or phone number"} value={filters.q} onChange={(q) => set({ q, page: "" })} />
          <Select aria-label="Tier" value={filters.tier || ""} onChange={(e) => set({ tier: e.target.value, page: "" })} className="!w-auto flex-1 sm:flex-none">
            <option value="">All tiers</option>
            {(list.data?.tiers || []).map((t) => <option key={t}>{t}</option>)}
          </Select>
          <Select aria-label="Sort by" value={filters.sort || "recent"} onChange={(e) => set({ sort: e.target.value === "recent" ? "" : e.target.value, page: "" })} className="!w-auto flex-1 sm:flex-none">
            {Object.entries(SORTS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </Select>
        </div>
        <Loaded of={list}>
          {(data) => <><List data={data} filtered={!!(filters.q || filters.tier)} clear={() => set({ q: "", tier: "", page: "" })} onOpen={(r) => set({ open: r.id })} /><Pages {...data} onChange={(page) => set({ page })} /></>}
        </Loaded>
      </div>
      <Panel open={!!open} onClose={() => set({ open: "" })} title={shown?.name || row?.name || "Guest"} note={shown && `Guest since ${shortDay(shown.joinedAt)}`}
        footer={mayChange && shown && <Button onClick={() => setChanging(true)}>Change points</Button>}>
        {shown ? <Guest key={shown.id} guest={shown} /> : guest.error ? <Problem error={guest.error} retry={guest.reload} /> : <Loading />}
      </Panel>
      {shown && (
        <ChangePoints key={`${shown.id}-${round}`} guest={shown} open={changing} onClose={() => setChanging(false)} onStale={guest.reload}
          onDone={({ points }) => { setChanging(false); setRound(round + 1); say(`Saved. ${points.toLocaleString("en-IN")} points now.`); guest.reload(); list.reload(); }} />
      )}
      {note}
    </>
  );
}

export default function CustomersPage() {
  return <Suspense fallback={<Loading />}><Customers /></Suspense>;
}
