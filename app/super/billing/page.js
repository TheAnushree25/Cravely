"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { queryString, useApi, useSettled } from "@/components/console/api";
import { Button, buttonClass, Card, Empty, Figure, Input, Loaded, Loading, PageHead, Person, Pill, Select, Table, Tabs, useNote } from "@/components/console/kit";
import { useGrant } from "@/components/console/Shell";
import { formatINR } from "@/lib/menu";
import { addMonths, CYCLES, fullDay, INVOICE_STATE, methodLabel, nextStep, SUB_STATE } from "@/modules/platform/billingRules";
import { ago, todayIst } from "@/modules/shared/time";
import NewInvoice from "./NewInvoice";
import Subscription from "./Subscription";

const Two = ({ top, under, bad }) => <>{top}{under && <span className={`block text-[13px] font-normal ${bad ? "text-error" : "text-muted"}`}>{under}</span>}</>;
const State = ({ of, names }) => <Pill tone={names[of].tone}>{names[of].label}</Pill>;

const LISTS = {
  invoices: {
    label: "Invoices", find: "Find a café or number", byMonth: true, nothing: "Nothing to collect", href: (r) => `/super/billing/invoices/${r.id}`,
    states: [["", "To collect"], ["overdue", "Overdue"], ["paid", "Paid"], ["void", "Void"], ["all", "All invoices"]],
    columns: [
      { key: "cafe", label: "Café", cell: (r) => <Person name={r.cafe} note={r.no} /> },
      { key: "due", label: "Pay by", cell: (r) => <Two top={fullDay(r.dueAt)} under={r.state === "overdue" && `Due ${ago(r.dueAt)}`} bad /> },
      { key: "state", label: "Status", cell: (r) => <State of={r.state} names={INVOICE_STATE} /> },
      { key: "total", label: "Amount", end: true, cell: (r) => <Two top={<strong>{formatINR(r.open || r.total)}</strong>} under={r.open > 0 && r.open < r.total && `of ${formatINR(r.total)}`} /> },
    ],
  },
  payments: {
    label: "Payments", find: "Find a café or invoice", byMonth: true, nothing: "No payments yet", href: (r) => `/super/billing/invoices/${r.invoiceId}`,
    columns: [
      { key: "cafe", label: "Café", cell: (r) => <Person name={r.cafe} note={r.no} /> },
      { key: "method", label: "Paid by", cell: (r) => <Two top={methodLabel(r.method)} under={r.reference} /> },
      { key: "paidAt", label: "Date", cell: (r) => fullDay(r.paidAt) },
      { key: "amount", label: "Amount", end: true, cell: (r) => <strong>{formatINR(r.amount)}</strong> },
    ],
  },
  subscriptions: {
    label: "Subscriptions", find: "Find a café", nothing: "No subscriptions yet",
    states: [["", "All cafés"], ...Object.entries(SUB_STATE).map(([id, { label }]) => [id, label])],
    columns: [
      { key: "cafe", label: "Café", cell: (r) => <Person name={r.cafe} note={`${r.plan}, ${CYCLES[r.cycle].label.toLowerCase()}`} /> },
      { key: "next", label: "Next", cell: (r) => <span className="text-muted">{nextStep(r)}</span> },
      { key: "state", label: "Status", cell: (r) => <State of={r.state} names={SUB_STATE} /> },
      { key: "monthly", label: "A month", end: true, cell: (r) => <strong>{formatINR(r.monthly)}</strong> },
    ],
  },
};

// The last two years, newest first: [["2026-12", "December 2026"], …]
const monthName = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", month: "long", year: "numeric" });
const months = () => Array.from({ length: 24 }, (_, i) => addMonths(`${todayIst().slice(0, 7)}-01`, -i)).map((d) => [d.slice(0, 7), monthName.format(new Date(d))]);

const Pick = ({ label, options, ...rest }) => (
  <Select aria-label={label} className="!w-auto min-w-0 flex-1 sm:flex-none" {...rest}>{options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</Select>
);

function List({ tab, tabs, filter, set, onOpen, round }) {
  const list = LISTS[tab];
  const [find, setFind] = useState(filter.q);
  const q = useSettled(find.trim());
  useEffect(() => { if (q !== filter.q) set({ q }); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useApi(`/api/super/billing/${tab}${queryString(filter)}`);
  const { reload } = rows, seen = useRef(round);
  useEffect(() => { if (seen.current !== round) { seen.current = round; reload(); } }, [round, reload]);
  const { q: asked, state, month } = filter, filtered = asked || state || month;
  const clear = () => { setFind(""); set({ q: "", state: "", month: "" }); };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        {tabs}
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Input type="search" aria-label={list.find} placeholder={list.find} value={find} onChange={(e) => setFind(e.target.value)} className="sm:!w-52" />
          {list.states && <Pick label="Status" value={state} onChange={(e) => set({ state: e.target.value })} options={list.states} />}
          {list.byMonth && <Pick label="Month" value={month} onChange={(e) => set({ month: e.target.value })} options={[["", "Any month"], ...months()]} />}
        </div>
      </div>
      <Loaded of={rows}>{(data) => (
        <Card flush>
          <Table label={list.label} rows={data.rows} columns={list.columns} rowKey={(r) => r.id || r.tenantId} href={list.href} onOpen={onOpen}
            empty={filtered ? <Empty title="Nothing matches" action={<Button tone="plain" onClick={clear}>Clear the filters</Button>} /> : <Empty title={list.nothing} />} />
        </Card>
      )}</Loaded>
      {rows.data?.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
          <a href={`/api/super/billing/export${queryString({ list: tab, q: asked, state, month })}`} download className={`${buttonClass("quiet", true)} -ml-3`}>Download CSV</a>
          {rows.data.pages > 1 && (
            <div className="flex items-center gap-3">
              <span>Page {rows.data.page} of {rows.data.pages}</span>
              <Button tone="plain" small disabled={rows.data.page <= 1} onClick={() => set({ page: rows.data.page - 1 })}>Back</Button>
              <Button tone="plain" small disabled={rows.data.page >= rows.data.pages} onClick={() => set({ page: rows.data.page + 1 })}>Next</Button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

// Nothing is shown before it is known, but the row keeps its height.
function Figures({ of: f }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Figure label="To collect" value={f ? formatINR(f.owed) : "\u00a0"} note={f?.owed ? `from ${f.cafes} ${f.cafes === 1 ? "café" : "cafés"}` : "\u00a0"} />
      <Figure label="Overdue" value={f ? formatINR(f.overdue) : "\u00a0"} tone={f?.overdue ? "bad" : undefined} />
      <Figure label="To bill now" value={f ? f.toBill : "\u00a0"} note={f?.toBill ? `${f.toBill === 1 ? "café waits" : "cafés wait"} for an invoice` : "\u00a0"} />
    </div>
  );
}

function Billing() {
  const router = useRouter();
  const params = useSearchParams();
  const canWrite = useGrant("billing", true);
  const owed = useApi("/api/super/billing");
  const [making, setMaking] = useState(false);
  const [round, setRound] = useState(0);
  const [note, say] = useNote();
  const tab = Object.hasOwn(LISTS, params.get("tab") || "") ? params.get("tab") : "invoices";
  const filter = Object.fromEntries(["q", "state", "month", "page"].map((k) => [k, params.get(k) || ""]));
  const open = params.get("open");
  const go = (fields) => router.replace(`/super/billing${queryString({ ...fields, tab: fields.tab === "invoices" ? "" : fields.tab })}`, { scroll: false });
  const set = (change) => go({ tab, ...filter, page: "", ...change });
  const tabs = <Tabs label="Show" value={tab} onChange={(id) => go({ tab: id })} items={Object.entries(LISTS).map(([id, { label }]) => ({ id, label }))} />;

  return (
    <div className="space-y-6">
      <PageHead title="Billing">{canWrite && <Button onClick={() => setMaking(true)}>New invoice</Button>}</PageHead>
      {owed.error && !owed.data ? null : <Figures of={owed.data} />}
      <List key={tab} tab={tab} tabs={tabs} filter={filter} set={set} round={round} onOpen={tab === "subscriptions" ? (r) => set({ page: filter.page, open: r.tenantId }) : undefined} />
      {making && <NewInvoice onClose={() => setMaking(false)} />}
      {open && <Subscription key={open} id={open} canWrite={canWrite} onClose={() => set({ page: filter.page })} onChanged={(text) => { say(text); setRound((n) => n + 1); owed.reload(); }} />}
      {note}
    </div>
  );
}

export default function BillingPage() {
  return <Suspense fallback={<Loading />}><Billing /></Suspense>;
}
