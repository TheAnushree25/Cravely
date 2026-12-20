"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { queryString, useApi, useSettled } from "@/components/console/api";
import { Button, Card, Empty, Input, Loaded, Loading, PageHead, Panel, Person, Pill, Select, Table } from "@/components/console/kit";
import { useGrant } from "@/components/console/Shell";
import { formatPaise } from "@/modules/shared/money";
import { ago, stamp } from "@/modules/shared/time";

const ROLES = [["guest", "Guests"], ["owner", "Owners"], ["manager", "Managers"], ["cashier", "Cashiers"]];
const REASONS = { sale: "Earned on an order", void: "Taken back, the bill was voided" };
const sentenceCase = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");

const Lines = ({ title, rows, none, children }) => (
  <section className="border-t border-line/60 pt-5">
    <h3 className="mb-2 font-sans text-sm font-bold">{title}</h3>
    {rows.length ? <ul className="space-y-3 text-sm">{rows.map(children)}</ul> : <p className="text-sm text-muted">{none}</p>}
  </section>
);
const Line = ({ what, when, value }) => (
  <li className="flex justify-between gap-4"><span className="min-w-0">{what}<span className="block text-[13px] text-muted">{when}</span></span><span className="shrink-0 font-semibold tabular-nums">{value}</span></li>
);

function Details({ id, onClose }) {
  const person = useApi(`/api/super/users/${encodeURIComponent(id)}`);
  const seeCafes = useGrant("cafes");
  const p = person.data;
  return (
    <Panel open onClose={onClose} title={p?.name || "Person"} note={p ? `${p.role} at ${p.cafe.name}` : undefined}>
      <Loaded of={person}>{() => (
        <div className="space-y-6">
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div><dt className="text-muted">Phone</dt><dd className="mt-1 font-semibold">{p.phone || "None"}</dd></div>
            <div className="min-w-0"><dt className="text-muted">Email</dt><dd className="mt-1 font-semibold [overflow-wrap:anywhere]">{p.email || "None"}</dd></div>
            <div><dt className="text-muted">Joined</dt><dd className="mt-1 font-semibold">{ago(p.joinedAt)}</dd></div>
            {p.guest ? <div><dt className="text-muted">Points</dt><dd className="mt-1 font-semibold tabular-nums">{p.points.toLocaleString("en-IN")}</dd></div>
              : <div><dt className="text-muted">Works at</dt><dd className="mt-1 font-semibold">{p.outlets.join(", ") || "All outlets"}</dd></div>}
          </dl>
          {p.guest && <>
            <Lines title="Last orders" rows={p.orders} none="No orders yet.">{(o) => <Line key={o.id} what={`${o.no ? `Order ${o.no}` : "Order"}, ${sentenceCase(o.status).toLowerCase()}`} when={stamp(o.at)} value={formatPaise(o.paise)} />}</Lines>
            <Lines title="Points" rows={p.history} none="No points earned or spent yet.">{(h) => <Line key={h.id} what={REASONS[h.reason] || sentenceCase(h.reason)} when={stamp(h.createdAt)} value={`${h.delta > 0 ? "+" : ""}${h.delta}`} />}</Lines>
          </>}
          {seeCafes && <Link href={`/super/cafes/${p.cafe.id}`} className="inline-block text-sm font-bold text-brand-dark underline-offset-2 hover:underline">Open {p.cafe.name}</Link>}
        </div>
      )}</Loaded>
    </Panel>
  );
}

function People() {
  const params = useSearchParams(), router = useRouter(), path = usePathname();
  const view = Object.fromEntries(["q", "role", "cafe", "after", "person"].map((k) => [k, params.get(k) || ""]));
  const go = (next, how = "replace") => router[how](`${path}${queryString({ ...view, ...next })}`, { scroll: "after" in next && how === "push" });
  const [typed, setTyped] = useState(view.q);
  const settled = useSettled(typed.trim());
  useEffect(() => { if (settled !== view.q) go({ q: settled, after: "" }); }, [settled]); // eslint-disable-line react-hooks/exhaustive-deps
  const { person, ...filters } = view;
  const list = useApi(`/api/super/users${queryString(filters)}`);
  const filtered = view.q || view.role || view.cafe;

  return (
    <div>
      <PageHead title="People" note="Guests and teams of every café." />
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_11rem_14rem]">
        <Input type="search" aria-label="Search people" placeholder="Name, full phone number or email" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={120} />
        <Select aria-label="Role" value={view.role} onChange={(e) => go({ role: e.target.value, after: "" })}><option value="">Every role</option>{ROLES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</Select>
        <Select aria-label="Café" value={view.cafe} onChange={(e) => go({ cafe: e.target.value, after: "" })}><option value="">Every café</option>{(list.data?.cafes || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
      </div>
      <Loaded of={list}>{({ rows, next }) => <>
        <Card flush>
          <Table label="People" rows={rows} onOpen={(r) => go({ person: r.id }, "push")}
            empty={filtered ? <Empty title="Nobody matches" action={<Button tone="plain" onClick={() => { setTyped(""); go({ q: "", role: "", cafe: "", after: "" }); }}>Clear the filters</Button>} /> : <Empty title="Nobody here yet" />}
            columns={[
              { key: "name", label: "Name", cell: (r) => <Person name={r.name} note={[r.phone, r.email].find((reach) => reach && reach !== r.name)} /> },
              { key: "role", label: "Role", cell: (r) => (r.off ? <Pill>{r.role}, deactivated</Pill> : r.role) },
              { key: "cafe", label: "Café", cell: (r) => r.cafe.name },
              { key: "joined", label: "Joined", end: true, cell: (r) => <span className="text-muted">{ago(r.joinedAt)}</span> },
            ]} />
        </Card>
        {(next || view.after) && (
          <div className="mt-4 flex justify-center gap-2">
            {view.after && <Button tone="plain" onClick={() => go({ after: "" }, "push")}>First page</Button>}
            {next && <Button tone="plain" onClick={() => go({ after: next }, "push")}>Next page</Button>}
          </div>
        )}
      </>}</Loaded>
      {person && <Details key={person} id={person} onClose={() => go({ person: "" })} />}
    </div>
  );
}

export default function UsersPage() {
  return <Suspense fallback={<Loading />}><People /></Suspense>;
}
