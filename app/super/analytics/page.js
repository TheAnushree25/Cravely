"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { queryString, send, useAction, useApi } from "@/components/console/api";
import { Columns, Lines, Ranking, Shares } from "@/components/console/Chart";
import { Button, buttonClass, Card, Empty, Figure, Loaded, Loading, PageHead, Panel, Person, Problem, Table, Tabs } from "@/components/console/kit";
import { monthLabel, monthOf, SPANS } from "@/modules/platform/analytics/mrr";
import { changeText, dayLabel, percentOf } from "@/modules/reporting/periods";
import { formatPaise } from "@/modules/shared/money";
import { ago } from "@/modules/shared/time";

const rupees = (r) => formatPaise(Math.round(r * 100));
const inRupees = (paise) => (paise === null ? null : paise / 100);
const count = (n, one, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;
const than = (now, before, since) => (now === before ? `Same as ${since}` : `${Math.abs(now - before)} ${now > before ? "more" : "fewer"} than ${since}`);

/* ------------------------------- The tables ------------------------------- */

// What was won or lost in a month, and by what when there is more than one reason.
function Moved({ row, kinds, sign }) {
  const parts = kinds.filter(([kind]) => row[kind]), amount = (kind) => formatPaise(Math.abs(row[kind]));
  if (!parts.length) return <span className="text-muted">Nothing</span>;
  return (
    <>
      {sign}{formatPaise(Math.abs(parts.reduce((sum, [kind]) => sum + row[kind], 0)))}
      <span className="block text-[13px] text-muted">{parts.map(([kind, label]) => (parts.length > 1 ? `${label} ${amount(kind)}` : label)).join(", ")}</span>
    </>
  );
}
const MONTHS = [
  { key: "month", label: "Month", cell: (r) => monthLabel(r.month) },
  { key: "won", label: "Won", cell: (r) => <Moved row={r} sign="+" kinds={[["new", "New"], ["expansion", "Upgrades"], ["reactivation", "Came back"]]} /> },
  { key: "lost", label: "Lost", cell: (r) => <Moved row={r} sign="−" kinds={[["contraction", "Downgrades"], ["churn", "Left"]]} /> },
  { key: "paying", label: "Cafés paying", phone: false },
  { key: "closing", label: "At the end", end: true, cell: (r) => <strong>{formatPaise(r.closing)}</strong> },
];

const Stayed = ({ left, all }) => (left === null ? <span className="text-muted">Too early</span> : `${percentOf(left, all)}%`);
const staying = (marks) => [
  { key: "month", label: "First paid in", cell: (c) => monthLabel(c.month) },
  { key: "cafes", label: "Cafés" },
  ...marks.map((n, i) => ({ key: n, label: `After ${count(n, "month")}`, cell: (c) => <><span className="sm:hidden">After {count(n, "month")}: </span><Stayed left={c.after[i]} all={c.cafes} /></> })),
  { key: "now", label: "Today", end: true, cell: (c) => <strong><Stayed left={c.now} all={c.cafes} /></strong> },
];

const CAFES = [
  { key: "name", label: "Café", cell: (c) => <Person name={c.name} note={c.plan} /> },
  { key: "orders", label: "Orders", cell: (c) => count(c.orders, "order") },
  { key: "paise", label: "Sales", end: true, cell: (c) => <strong>{formatPaise(c.paise)}</strong> },
];

/* ------------------------------- The page ------------------------------- */

function Numbers({ data }) {
  const since = dayLabel(data.first), { income, paying, kept, sales, trials } = data;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Figure label="Monthly income" value={formatPaise(income.paise)} note={`${changeText(income.change, since)}. ${formatPaise(income.paise * 12)} a year.`} />
        <Figure label="Cafés paying" value={paying.now} note={than(paying.now, paying.before, since)} />
        <Figure label="Income kept" value={kept ? `${kept.net}%` : "–"}
          note={kept ? `${kept.gross}% without upgrades. ${kept.before === null ? "No earlier data." : `${kept.before}% the time before.`}` : `No café paid before ${since}`} />
        <Figure label="Café sales" value={sales ? formatPaise(sales.paise) : "–"} note={sales ? changeText(sales.change) : "Nothing counted yet"} />
      </div>

      <Card title="Monthly income">
        <Lines label="Monthly income" note="At the end of each month" labels={data.line.map((m) => monthLabel(m.month))} format={rupees} series={[{ name: "Monthly income", values: data.line.map((m) => inRupees(m.paise)) }]} />
      </Card>

      <Card title="What changed" flush>
        <Table label="Changes by month" columns={MONTHS} rows={[...data.rows].reverse()} rowKey={(r) => r.month} />
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card title="Plans">
          {data.plans.length ? (
            <Ranking label="Monthly income by plan" note="Monthly income by plan, today" unit="Monthly income" format={rupees}
              items={data.plans.map((p) => ({ label: p.name, value: p.paise / 100, note: count(p.cafes, "café") + (p.trials ? `, ${count(p.trials, "trial")}` : "") }))} />
          ) : <p className="text-sm text-muted">No plans yet.</p>}
        </Card>
        <Card title="Trials">
          {trials.started ? (
            <Shares label={`Trials since ${since}`} note={trials.rate === null ? "None of them is over yet" : `${trials.rate}% of those that are over became customers`} unit="Trials"
              items={[{ label: "Became customers", value: trials.converted }, { label: "Ended", value: trials.ended }, { label: "Still running", value: trials.running }]} />
          ) : <p className="text-sm text-muted">No trial has started since {since}.</p>}
        </Card>
      </div>

      <Card title="Do cafés stay?" note="How many of the cafés that began together still pay" flush>
        {data.cohorts.length ? <Table label="Cafés that still pay, by the month they began" columns={staying(data.marks)} rows={[...data.cohorts].reverse()} rowKey={(c) => c.month} />
          : <p className="p-5 text-sm text-muted">No café began to pay since {since}.</p>}
      </Card>

      <Card title="Café sales">
        <Columns label="Café sales by month" unit="Sales" format={rupees} note={`What guests paid the cafés${data.countedAt ? `, counted ${ago(data.countedAt)}` : ""}`}
          data={data.salesLine.map((m) => ({ label: monthLabel(m.month), value: inRupees(m.paise), note: m.orders === null ? "" : count(m.orders, "order") + (m.month === monthOf() ? " so far" : "") }))} />
      </Card>

      <Card title="Busiest cafés" flush>
        <Table label="Busiest cafés" columns={CAFES} rows={data.top} href={(c) => `/super/cafes/${c.id}`} empty={<Empty title="No sales yet">They appear here with the first paid order.</Empty>} />
      </Card>
    </div>
  );
}

function Analytics() {
  const router = useRouter(), params = useSearchParams(), summary = useAction();
  const [words, setWords] = useState(null);
  const months = Object.hasOwn(SPANS, params.get("months") || "") ? params.get("months") : "6", asked = queryString({ months });
  const page = useApi(`/api/super/analytics${asked}`);

  return (
    <div>
      <PageHead title="Analytics" note={page.data ? `Since ${dayLabel(page.data.first)} ${page.data.first.slice(0, 4)}` : " "}>
        {page.data?.ai && (
          <Button tone="quiet" busy={summary.busy} busyText="Reading…" onClick={() => summary.run(async () => setWords((await send(`/api/super/analytics/summary${asked}`)).lines))}>Sum it up</Button>
        )}
        <a href={`/api/super/analytics/export${asked}`} className={buttonClass("plain")} download>Download CSV</a>
      </PageHead>
      <div className="mb-6">
        <Tabs label="Period" value={months} onChange={(id) => router.replace(`/super/analytics${queryString({ months: id === "6" ? "" : id })}`, { scroll: false })}
          items={Object.keys(SPANS).map((id) => ({ id, label: `${id} months` }))} />
      </div>
      <Problem error={summary.error} className="mb-6" />
      <Loaded of={page}>{(data) => <Numbers data={data} />}</Loaded>
      <Panel small open={!!words} onClose={() => setWords(null)} title="In short" note="Written by AI from the totals on this page">
        <div className="space-y-3 text-[15px] leading-relaxed">{words?.map((line) => <p key={line}>{line}</p>)}</div>
      </Panel>
    </div>
  );
}

export default function AnalyticsPage() {
  return <Suspense fallback={<Loading />}><Analytics /></Suspense>;
}
