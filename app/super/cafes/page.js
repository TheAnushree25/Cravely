"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { queryString, useApi, useSettled } from "@/components/console/api";
import { Button, Card, Empty, Field, Input, LinkButton, Loaded, Loading, PageHead, Panel, Person, Pill, Select, Table } from "@/components/console/kit";
import { useGrant } from "@/components/console/Shell";
import { SUB_STATE } from "@/modules/platform/billingRules";
import { CAFE_STATE } from "@/modules/platform/cafeRules";
import { formatPaise } from "@/modules/shared/money";
import { ago, shortDay } from "@/modules/shared/time";
import Pager from "./Pager";

const FILTERS = ["q", "state", "billing", "plan", "sort", "page"];
const NONE = Object.fromEntries(FILTERS.map((k) => [k, ""]));
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const billingNote = ({ billing, trialEndsAt }) => {
  if (billing === "trialing" && trialEndsAt) return `Trial until ${shortDay(trialEndsAt)}`;
  return { none: "No subscription", active: "" }[billing] ?? SUB_STATE[billing].label;
};

const COLUMNS = [
  { key: "name", label: "Café", cell: (c) => <Person name={c.name} note={`${c.slug}, ${count(c.outlets, "outlet", "outlets")}`} /> },
  { key: "plan", label: "Plan", cell: (c) => <>{c.plan}{billingNote(c) && <span className="block text-[13px] text-muted">{billingNote(c)}</span>}</> },
  { key: "last", label: "Last order", cell: (c) => <span className="text-muted">{c.lastOrderAt ? ago(c.lastOrderAt) : "No orders yet"}</span> },
  {
    key: "open", label: "To look at", cell: (c) => (c.unpaidPaise || c.tickets ? (
      <>
        {c.unpaidPaise > 0 && <span className="block">{formatPaise(c.unpaidPaise)} unpaid</span>}
        {c.tickets > 0 && <span className="block">{count(c.tickets, "open ticket", "open tickets")}</span>}
      </>
    ) : null),
  },
  { key: "state", label: "State", end: true, cell: (c) => <Pill tone={CAFE_STATE[c.state].tone}>{CAFE_STATE[c.state].label}</Pill> },
];

function Cafes() {
  const router = useRouter(), params = useSearchParams();
  const canWrite = useGrant("cafes", true), seesBilling = useGrant("billing");
  const filter = Object.fromEntries(FILTERS.map((k) => [k, params.get(k) || ""]));
  const set = (change) => router.replace(`/super/cafes${queryString({ ...filter, page: "", ...change })}`, { scroll: false });
  const [find, setFind] = useState(filter.q);
  const q = useSettled(find.trim());
  useEffect(() => { if (q !== filter.q) set({ q }); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const [more, setMore] = useState(false);
  const cafes = useApi(`/api/super/tenants${queryString(filter)}`);
  const narrowed = filter.q || filter.state || filter.billing || filter.plan;
  const extra = [filter.plan, filter.sort].filter(Boolean).length;
  const choose = (key) => ({ value: filter[key], onChange: (e) => set({ [key]: e.target.value }) });

  return (
    <div>
      <PageHead title="Cafés" note={cafes.data ? count(cafes.data.total, "café", "cafés") : "\u00a0"}>
        {canWrite && <LinkButton href="/super/cafes/new">Set up a café</LinkButton>}
      </PageHead>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input type="search" aria-label="Find a café" placeholder="Find a café" value={find} onChange={(e) => setFind(e.target.value)} className="sm:max-w-64" />
        <Select aria-label="State" {...choose("state")} className="!w-auto grow sm:grow-0">
          <option value="">All states</option>
          {Object.entries(CAFE_STATE).map(([id, s]) => <option key={id} value={id}>{s.label}</option>)}
        </Select>
        {seesBilling && (
          <Select aria-label="Billing" {...choose("billing")} className="!w-auto grow sm:grow-0">
            <option value="">All billing</option>
            {Object.entries(SUB_STATE).map(([id, s]) => <option key={id} value={id}>{s.label}</option>)}
            <option value="none">No subscription</option>
          </Select>
        )}
        <Button tone="quiet" onClick={() => setMore(true)}>More filters{extra > 0 && ` (${extra})`}</Button>
      </div>
      <Card flush>
        <Loaded of={cafes}>{(data) => (
          <Table label="Cafés" rows={data.rows} columns={COLUMNS} href={(c) => `/super/cafes/${c.id}`}
            empty={narrowed
              ? <Empty title="No café matches" action={<Button tone="plain" onClick={() => { setFind(""); set(NONE); }}>Clear the filters</Button>} />
              : <Empty title="No cafés yet">The first one takes about five minutes to set up.</Empty>} />
        )}</Loaded>
      </Card>
      {cafes.data && <Pager page={cafes.data.page} pages={cafes.data.pages} onPage={(page) => set({ page })} />}

      <Panel small open={more} onClose={() => setMore(false)} title="More filters"
        footer={<>{extra > 0 && <Button tone="quiet" onClick={() => set({ plan: "", sort: "" })}>Clear</Button>}<Button onClick={() => setMore(false)}>Done</Button></>}>
        <div className="space-y-5">
          <Field label="Plan">
            <Select {...choose("plan")}>
              <option value="">All plans</option>{cafes.data?.plans.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
            </Select>
          </Field>
          <Field label="Order">
            <Select {...choose("sort")}>
              <option value="">Newest first</option><option value="name">By name</option><option value="quiet">Longest without an order first</option>
            </Select>
          </Field>
        </div>
      </Panel>
    </div>
  );
}

export default function CafesPage() {
  return <Suspense fallback={<Loading />}><Cafes /></Suspense>;
}
