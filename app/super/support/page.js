"use client";

import { useRouter } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { queryString, useApi } from "@/components/console/api";
import Icon from "@/components/console/Icon";
import { Button, Card, Empty, Loaded, Loading, PageHead, Person, Pill, Problem, Select, Table, Tabs } from "@/components/console/kit";
import { useGrant } from "@/components/console/Shell";
import { NewConversation, Pager, SearchBox, useFilters } from "@/components/support/parts";
import { dueText, PRIORITIES } from "@/modules/platform/supportRules";

// Each view with what an empty one means.
const VIEWS = {
  open: ["Open", "Every café has its answer"],
  mine: ["Mine", "Nothing is yours right now"],
  waiting: ["Waiting for the café", "No café owes us an answer"],
  risk: ["At risk", "Nothing is late or due in the next 2 hours"],
  closed: ["Closed", "Nothing closed yet"],
};

function Queue() {
  const [filters, set] = useFilters(), router = useRouter(), write = useGrant("support", true);
  const { tab = "open", q, priority, owner, cafe } = filters;
  const list = useApi(`/api/super/support${queryString(filters)}`, { every: 60_000 });
  const lists = useApi("/api/super/support/choices");
  const [writing, setWriting] = useState(false);
  const search = useCallback((words) => set({ q: words }), [set]);
  const onlyCafe = cafe && (lists.data?.cafes.find((c) => c.id === cafe)?.name || "One café");

  return (
    <div className="space-y-6">
      <PageHead title="Support" note="What waits for our answer, the most urgent first.">{write && <Button disabled={!lists.data} onClick={() => setWriting(true)}>Write to a café</Button>}</PageHead>
      {lists.error && <Problem error={lists.error} retry={lists.reload} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs label="Show" value={tab} onChange={(id) => set({ tab: id === "open" ? "" : id })} items={Object.entries(VIEWS).map(([id, [label]]) => ({ id, label, count: list.data?.counts[id] }))} />
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <SearchBox aria-label="Search" placeholder="Subject, number or café" value={q} onChange={search} className="sm:w-56" />
          <Select aria-label="Priority" value={priority || ""} onChange={(e) => set({ priority: e.target.value })} className="!w-auto flex-1">
            <option value="">Any priority</option>{Object.entries(PRIORITIES).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
          </Select>
          <Select aria-label="Assigned to" value={owner || ""} onChange={(e) => set({ owner: e.target.value })} className="!w-auto flex-1">
            <option value="">Anyone</option><option value="none">Not assigned</option>{lists.data?.team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          {onlyCafe && <Button tone="plain" aria-label={`Only ${onlyCafe}. Show every café`} onClick={() => set({ cafe: "" })}>{onlyCafe}<Icon name="close" size={16} /></Button>}
        </div>
      </div>
      <Card flush>
        <Loaded of={list}>{(data) => (
          <Table label="Conversations" rows={data.rows} href={(t) => `/super/support/${t.id}${queryString(filters)}`}
            empty={q || priority || owner || cafe
              ? <Empty title="Nothing matches" action={<Button tone="plain" onClick={() => set({ q: "", priority: "", owner: "", cafe: "" })}>Clear the filters</Button>} />
              : <Empty title={(VIEWS[tab] || VIEWS.open)[1]} />}
            columns={[
              { key: "subject", label: "Conversation", cell: (t) => <><span className="block">#{t.no} {t.subject}</span><span className="block text-[13px] font-normal text-muted">{t.tenant.name}</span></> },
              { key: "owner", label: "Assigned to", cell: (t) => (t.assignee ? <Person name={t.assignee} /> : <span className="text-muted">Not assigned</span>) },
              { key: "priority", label: "Priority", phone: false, cell: (t) => PRIORITIES[t.priority].label },
              { key: "due", label: "Answer", end: true, cell: (t) => { const due = dueText(t); return <Pill tone={due.tone}>{due.text}</Pill>; } },
            ]} />
        )}</Loaded>
      </Card>
      {list.data && <Pager data={list.data} onPage={(page) => set({ page })} />}
      {lists.data && (
        <NewConversation open={writing} onClose={() => setWriting(false)} onOpened={({ id }) => router.push(`/super/support/${id}`)} url="/api/super/support"
          title="Write to a café" note="It goes on your list, and the café can answer." cafes={lists.data.cafes} />
      )}
    </div>
  );
}

export default function SupportPage() {
  return <Suspense fallback={<Loading />}><Queue /></Suspense>;
}
