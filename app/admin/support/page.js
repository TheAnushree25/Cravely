"use client";

import { useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { queryString, useApi } from "@/components/console/api";
import { Button, Card, Empty, Loaded, Loading, PageHead, Pill, Table, Tabs } from "@/components/console/kit";
import { NewConversation, Pager, useFilters } from "@/components/support/parts";
import { CAFE_STATES, TOPICS } from "@/modules/platform/supportRules";
import { ago } from "@/modules/shared/time";

function Support() {
  const [filters, set] = useFilters(), router = useRouter();
  const { tab = "open", page, about = "" } = filters, topic = Object.hasOwn(TOPICS, about) ? about : "";
  const list = useApi(`/api/admin/support${queryString({ tab, page })}`, { every: 60_000 });
  const [writing, setWriting] = useState(!!topic);
  const close = () => { setWriting(false); if (about) set({ about: "" }); };
  // Going back must not open the form again, so its own address is left behind.
  const opened = ({ id }) => router[about ? "replace" : "push"](`/admin/support/${id}`);

  return (
    <div className="space-y-6">
      <PageHead title="Support" note="Tell us when something doesn't work, or ask us anything."><Button onClick={() => setWriting(true)}>Write to us</Button></PageHead>
      <Tabs label="Show" value={tab} onChange={(id) => set({ tab: id === "open" ? "" : id })}
        items={[{ id: "open", label: "Open", count: list.data?.counts.open }, { id: "closed", label: "Closed", count: list.data?.counts.closed }]} />
      <Card flush>
        <Loaded of={list}>{(data) => (
          <Table label="Conversations" rows={data.rows} href={(t) => `/admin/support/${t.id}${queryString({ ...filters, about: "" })}`}
            empty={tab === "closed" ? <Empty title="Nothing closed yet" /> : <Empty title="Nothing open" action={<Button tone="plain" onClick={() => setWriting(true)}>Write to us</Button>}>Your questions and our answers show up here.</Empty>}
            columns={[
              { key: "subject", label: "Conversation", cell: (t) => <><span className="block">{t.subject}</span><span className="line-clamp-1 max-w-xl text-[13px] font-normal text-muted">{t.last}</span></> },
              { key: "when", label: "Last message", cell: (t) => <span className="whitespace-nowrap text-muted">{ago(t.lastAt)}</span> },
              { key: "state", label: "State", end: true, cell: (t) => <Pill tone={CAFE_STATES[t.status].tone}>{CAFE_STATES[t.status].label}</Pill> },
            ]} />
        )}</Loaded>
      </Card>
      {list.data && <Pager data={list.data} onPage={(n) => set({ page: n })} />}
      <NewConversation open={writing} onClose={close} onOpened={opened} url="/api/admin/support" title="Write to us" about={topic} />
    </div>
  );
}

export default function SupportPage() {
  return <Suspense fallback={<Loading />}><Support /></Suspense>;
}
