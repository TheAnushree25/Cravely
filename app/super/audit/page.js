"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { queryString, useApi, useSettled } from "@/components/console/api";
import { Button, buttonClass, Card, Empty, Field, Input, Loaded, Loading, PageHead, Panel, Person, Select } from "@/components/console/kit";
import { useGrant } from "@/components/console/Shell";
import { clock, istParts, longDay, stamp, todayIst } from "@/modules/shared/time";

// One group of entries for every day: [["2026-12-20", [entry, …]], …]
function byDay(rows) {
  const days = new Map();
  for (const r of rows) { const day = istParts(r.at).dateStr; days.set(day, [...(days.get(day) || []), r]); }
  return [...days];
}

function Entry({ row, onClose }) {
  const seeCafes = useGrant("cafes");
  const facts = [["When", stamp(row.at)], ["Who", [row.who, row.role].filter(Boolean).join(", ")], row.email && row.email !== row.who && ["Email", row.email], ...row.details.map((d) => [d.label, d.value])].filter(Boolean);
  return (
    <Panel open onClose={onClose} title={`${row.who} ${row.says}`}>
      <dl className="divide-y divide-line/60 text-sm">
        {facts.map(([label, value], i) => <div key={i} className="grid grid-cols-[8rem_1fr] gap-4 py-3"><dt className="text-muted">{label}</dt><dd className="font-semibold [overflow-wrap:anywhere]">{value}</dd></div>)}
      </dl>
      {row.cafe && seeCafes && <Link href={`/super/cafes/${row.cafe.id}`} className="mt-5 inline-block text-sm font-bold text-brand-dark underline-offset-2 hover:underline">Open {row.cafe.name}</Link>}
    </Panel>
  );
}

function Log() {
  const params = useSearchParams(), router = useRouter(), path = usePathname();
  const view = Object.fromEntries(["cafe", "person", "kind", "from", "to", "after"].map((k) => [k, params.get(k) || ""]));
  const go = (next, how = "replace") => router[how](`${path}${queryString({ ...view, ...next })}`, { scroll: how === "push" });
  const [typed, setTyped] = useState(view.cafe);
  const settled = useSettled(typed.trim());
  useEffect(() => { if (settled !== view.cafe) go({ cafe: settled, after: "" }); }, [settled]); // eslint-disable-line react-hooks/exhaustive-deps
  const [more, setMore] = useState(false);
  const [openId, setOpenId] = useState(null);
  const { after, ...filters } = view;
  const log = useApi(`/api/super/audit${queryString(view)}`);
  const open = log.data?.rows.find((r) => r.id === openId);
  const hidden = (view.kind ? 1 : 0) + (view.from || view.to ? 1 : 0);
  const clear = () => { setTyped(""); go({ cafe: "", person: "", kind: "", from: "", to: "", after: "" }); };

  return (
    <div>
      <PageHead title="Audit log" note="Who did what, and when.">
        <a className={buttonClass("plain")} href={`/api/super/audit/export${queryString(filters)}`} download>Download</a>
      </PageHead>
      <div className="mb-6 grid gap-3 sm:grid-cols-[1fr_13rem_auto]">
        <Input type="search" aria-label="Find a café" placeholder="Find a café" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={80} />
        <Select aria-label="Person" value={view.person} onChange={(e) => go({ person: e.target.value, after: "" })}><option value="">Everyone</option>{(log.data?.people || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
        <Button tone="plain" onClick={() => setMore(true)}>{hidden ? `More filters (${hidden})` : "More filters"}</Button>
      </div>
      <Loaded of={log}>{({ rows, next, kinds }) => <>
        {!rows.length && <Card flush>{Object.values(filters).some(Boolean) ? <Empty title="Nothing matches" action={<Button tone="plain" onClick={clear}>Clear the filters</Button>} /> : <Empty title="Nothing here yet" />}</Card>}
        {byDay(rows).map(([day, list]) => (
          <section key={day} className="mb-8" aria-label={longDay(list[0].at)}>
            <h2 className="mb-3 text-xl">{day === todayIst() ? "Today" : longDay(list[0].at)}</h2>
            <ul className="sheet divide-y divide-line/60 overflow-hidden">
              {list.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => setOpenId(r.id)} className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left text-sm font-bold transition-colors hover:bg-canvas/70 [overflow-wrap:anywhere]">
                    <Person name={r.who} note={r.says} /><span className="shrink-0 text-[13px] font-normal tabular-nums text-muted">{clock(r.at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {(next || after) && (
          <div className="flex justify-center gap-2">
            {after && <Button tone="plain" onClick={() => go({ after: "" }, "push")}>Newest</Button>}
            {next && <Button tone="plain" onClick={() => go({ after: next }, "push")}>Older</Button>}
          </div>
        )}
        <Panel small open={more} onClose={() => setMore(false)} title="More filters" footer={<><Button tone="plain" onClick={() => go({ kind: "", from: "", to: "", after: "" })}>Clear</Button><Button onClick={() => setMore(false)}>Done</Button></>}>
          <div className="space-y-5">
            <Field label="What"><Select value={view.kind} onChange={(e) => go({ kind: e.target.value, after: "" })}><option value="">Everything</option>{kinds.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</Select></Field>
            <Field label="From"><Input type="date" value={view.from} max={view.to || todayIst()} onChange={(e) => go({ from: e.target.value, after: "" })} /></Field>
            <Field label="To"><Input type="date" value={view.to} min={view.from} max={todayIst()} onChange={(e) => go({ to: e.target.value, after: "" })} /></Field>
          </div>
        </Panel>
      </>}</Loaded>
      {open && <Entry row={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}

export default function AuditPage() {
  return <Suspense fallback={<Loading />}><Log /></Suspense>;
}
