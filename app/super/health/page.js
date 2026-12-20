"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { queryString, send, useAction, useApi } from "@/components/console/api";
import { Button, Card, Confirm, Loaded, Loading, More, PageHead, Panel, Person, Pill, Problem, Table, useNote } from "@/components/console/kit";
import { useGrant } from "@/components/console/Shell";
import { ago, clock, stamp } from "@/modules/shared/time";
import Pager from "../cafes/Pager";

const STATES = {
  good: { label: "Working", tone: "good", dot: "bg-green-600" },
  bad: { label: "Needs attention", tone: "bad", dot: "bg-error" },
  off: { label: "Not set up", tone: "calm" },
  stale: { label: "Out of date", tone: "warn", dot: "bg-amber-500" },
  unknown: { label: "Not checked", tone: "calm", dot: "bg-ink/25" },
};

const SERVICES = [
  { key: "label", label: "Service" },
  { key: "detail", label: "Last check", cell: (c) => <>{c.detail || "Nothing yet"}{c.todo && <span className="mt-0.5 block max-w-xl text-[13px] text-muted">{c.todo}</span>}</> },
  { key: "state", label: "State", end: true, cell: (c) => <Pill tone={STATES[c.state].tone}>{STATES[c.state].label}</Pill> },
];
const MESSAGES = [
  { key: "cafe", label: "Café", cell: (m) => <Person name={m.cafe} note={m.about} /> },
  { key: "why", label: "What happened" },
  { key: "stopped", label: "Stopped", end: true, cell: (m) => <span className="text-muted">{ago(m.stopped)}</span> },
];

/* ------------------------------- One service ------------------------------- */

// One bar a check, the oldest on the left. A problem is red and also taller.
function History({ looks }) {
  const bars = [...looks].reverse(), bad = looks.filter((l) => !l.ok);
  if (!bars.length) return null;
  return (
    <section>
      <h3 className="text-sm font-bold">The last {bars.length === 1 ? "check" : `${bars.length} checks`}</h3>
      <div role="img" aria-label={`${bad.length || "None"} of ${bars.length} found a problem`} className="mt-3 flex h-9 items-end gap-1">
        {bars.map((l, i) => <span key={i} title={`${stamp(l.at)}: ${l.detail}`} className={`max-w-4 flex-1 rounded-full ${l.ok ? "h-4 bg-green-700/30" : "h-9 bg-error"}`} />)}
      </div>
      <p className="mt-2 text-[13px] text-muted">{stamp(bars[0].at)}{bars.length > 1 && ` to ${clock(bars.at(-1).at)}`}</p>
      {bad.length > 0 && (
        <ul className="mt-4 divide-y divide-line/60 border-t border-line/60">
          {bad.slice(0, 5).map((l, i) => <li key={i} className="py-3 text-sm">{l.detail}<span className="block text-[13px] text-muted">{stamp(l.at)}</span></li>)}
        </ul>
      )}
    </section>
  );
}

const Jobs = ({ jobs }) => (
  <section>
    <h3 className="text-sm font-bold">Last run of each job</h3>
    <ul className="mt-2 divide-y divide-line/60">
      {jobs.map((j) => (
        <li key={j.name} className="flex items-start justify-between gap-4 py-3 text-sm">
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {j.label}
            <span className={`block text-[13px] ${j.failing ? "text-error" : "text-muted"}`}>{j.failing ? `${j.error || "It failed"} (${ago(j.failed)})` : `Ran ${ago(j.ok)}`}</span>
          </span>
          <Pill tone={j.failing ? "bad" : "good"}>{j.failing ? "Failed" : "Fine"}</Pill>
        </li>
      ))}
    </ul>
  </section>
);

/* ------------------------------- The page ------------------------------- */

function Health() {
  const router = useRouter(), page = useSearchParams().get("page") || "", canWrite = useGrant("health", true);
  const health = useApi(`/api/super/health${queryString({ page })}`, { every: 60_000 });
  const [open, setOpen] = useState(null), [message, setMessage] = useState(null), [ask, setAsk] = useState(null);
  const [note, say] = useNote(), check = useAction(), retry = useAction();
  // The list is read again after a refusal too: somebody else may have been faster.
  const settle = async (act, text) => {
    try { await send("/api/super/health/messages", { body: { id: message.id, act } }); }
    finally { await health.reload(); }
    setMessage(null); say(text);
  };
  const look = health.data?.checks.find((c) => c.name === open);

  return (
    <div>
      <PageHead title="Health">
        {canWrite && <Button tone="plain" busy={check.busy} busyText="Checking…" onClick={() => check.run(async () => { await send("/api/super/health"); await health.reload(); })}>Check now</Button>}
      </PageHead>
      <Problem error={check.error} className="mb-6" />
      <Loaded of={health}>{({ state, says, todo, at, checks, failed }) => {
        const running = checks.filter((c) => !c.setup || c.state === "bad"), setup = checks.filter((c) => !running.includes(c));
        const list = (label, rows) => <Card flush><Table label={label} columns={SERVICES} rows={rows} rowKey={(c) => c.name} onOpen={(c) => setOpen(c.name)} /></Card>;
        return (
          <div className="space-y-6">
            <section className="flex items-start gap-4" aria-live="polite">
              <span aria-hidden className={`mt-[11px] h-3 w-3 shrink-0 rounded-full ${STATES[state].dot}`} />
              <div>
                <p className="serif text-[26px] font-medium leading-tight sm:text-[30px]">{says}</p>
                <p className="mt-1.5 text-[15px] text-muted">{todo || `Checked ${ago(at)}`}</p>
              </div>
            </section>
            {list("Services", running)}
            {failed.total > 0 && (
              <div>
                <Card title="Messages that couldn't be sent" flush>
                  <Table label="Messages that couldn't be sent" columns={MESSAGES} rows={failed.rows} onOpen={(m) => { retry.setError(""); setMessage(m); }} />
                </Card>
                <Pager page={failed.page} pages={failed.pages} onPage={(n) => router.replace(`/super/health${queryString({ page: n > 1 && n })}`, { scroll: false })} />
              </div>
            )}
            {setup.length > 0 && <More label="What is set up">{list("What is set up", setup)}</More>}
          </div>
        );
      }}</Loaded>

      <Panel open={!!look} onClose={() => setOpen(null)} title={look?.label} note={look && STATES[look.state].label}>
        {look && (
          <div className="space-y-7">
            <p className="text-[15px] leading-relaxed">{look.detail || "Nothing has been checked yet."}{look.todo && <span className="mt-2 block text-muted">{look.todo}</span>}</p>
            {look.name === "jobs" && health.data.jobs.length > 0 && <Jobs jobs={health.data.jobs} />}
            <History looks={look.history} />
          </div>
        )}
      </Panel>

      <Panel open={!!message} onClose={() => !retry.busy && setMessage(null)} title={message?.cafe} note={message?.about}
        footer={canWrite && (
          <>
            <Button tone="quiet" disabled={retry.busy} onClick={() => setAsk({ title: "Drop this message?", text: "It won't be sent, and it leaves this list.", yes: "Drop it", tone: "danger", work: () => settle("drop", "Dropped.") })}>Drop</Button>
            <Button busy={retry.busy} onClick={() => retry.run(() => settle("retry", "It goes out within a minute."))}>Try again</Button>
          </>
        )}>
        {message && (
          <div className="space-y-5 text-[15px] leading-relaxed">
            <p>{message.why}</p>
            <p className="text-sm text-muted">Tried {message.tries} {message.tries === 1 ? "time" : "times"} since {stamp(message.since)}.<span className="mt-1 block [overflow-wrap:anywhere]">Error: {message.error || "none was kept"}</span></p>
            <Problem error={retry.error} />
          </div>
        )}
      </Panel>
      <Confirm ask={ask} onDone={() => setAsk(null)} />
      {note}
    </div>
  );
}

export default function HealthPage() {
  return <Suspense fallback={<Loading />}><Health /></Suspense>;
}
