"use client";

import { Suspense, useState } from "react";
import { queryString, send, useApi } from "@/components/console/api";
import { Button, Card, Confirm, Empty, LinkButton, Loaded, Loading, PageHead, Panel, Pill, Table, useNote } from "@/components/console/kit";
import { useGrant } from "@/components/console/Shell";
import { Pager, useFilters } from "@/components/support/parts";
import { NOBODY, peopleText, reachText, share, STATE } from "@/modules/platform/announcementRules";
import { stamp } from "@/modules/shared/time";

const State = ({ of }) => <Pill tone={STATE[of].tone}>{STATE[of].label}</Pill>;
const Fact = ({ label, children }) => <div className="flex justify-between gap-8 py-3"><dt className="shrink-0 text-muted">{label}</dt><dd className="text-right font-semibold">{children}</dd></div>;

function Details({ row, write, onClose, onStop }) {
  const waiting = row?.state === "scheduled", never = row?.state === "cancelled";
  return (
    <Panel open={!!row} onClose={onClose} title={row?.title || ""}
      footer={write && (waiting || row?.state === "sent") && <Button tone="danger" onClick={() => onStop(row)}>{waiting ? "Cancel it" : "Take it down"}</Button>}>
      {row && (
        <>
          <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{row.body}</p>
          <dl className="mt-6 divide-y divide-line/60 text-sm">
            <Fact label="State"><State of={row.state} /></Fact>
            <Fact label="For">{row.audience}{row.cafeNames.length > 0 && <span className="block font-normal text-muted">{row.cafeNames.join(", ")}</span>}</Fact>
            <Fact label={waiting ? "Goes out" : never ? "Was to go out" : "Went out"}>{stamp(row.when)}</Fact>
            <Fact label={waiting || never ? "Counted" : "Reached"}>{reachText(row)}</Fact>
            {row.seen !== undefined && (
              <>
                <Fact label="Seen">{share(row.seen, row.people)}</Fact>
                <Fact label="Confirmed">{share(row.confirmed, row.people)}</Fact>
                <Fact label="Dismissed">{share(row.dismissed, row.people)}</Fact>
              </>
            )}
            <Fact label="Written by">{row.by}</Fact>
            {row.cancelledAt && <Fact label={STATE[row.state].label}>{row.cancelledBy === NOBODY ? "Nobody was left to get it" : row.cancelledBy}<span className="block font-normal text-muted">{stamp(row.cancelledAt)}</span></Fact>}
          </dl>
        </>
      )}
    </Panel>
  );
}

function Announcements() {
  const [{ page, open }, set] = useFilters(), write = useGrant("announcements", true);
  const list = useApi(`/api/super/announcements${queryString({ page })}`, { every: 60_000 });
  const [ask, setAsk] = useState(null), [note, say] = useNote();

  const stop = (row) => {
    const waiting = row.state === "scheduled";
    setAsk({
      title: waiting ? "Cancel this announcement?" : "Take this announcement down?", yes: waiting ? "Don't send it" : "Take it down", tone: "danger",
      text: waiting ? "Nobody will get it. To send it later, write it again." : "Cafés that haven't closed it yet stop seeing it. The numbers stay here.",
      work: async () => {
        const { sent } = await send(`/api/super/announcements/${row.id}/cancel`);
        say(!sent ? "Cancelled" : waiting ? "It had just gone out, and is taken down now" : "Taken down");
      },
    });
  };

  return (
    <div className="space-y-6">
      <PageHead title="Announcements" note="Short news at the top of every café's console.">{write && <LinkButton href="/super/announcements/new">New announcement</LinkButton>}</PageHead>
      <Card flush>
        <Loaded of={list}>{(data) => (
          <Table label="Announcements" rows={data.rows} onOpen={(a) => set({ open: a.id, page })}
            empty={<Empty title="Nothing sent yet" action={write && <LinkButton tone="plain" href="/super/announcements/new">Write the first one</LinkButton>}>What you send shows up here, with how many people saw it.</Empty>}
            columns={[
              { key: "title", label: "Announcement", cell: (a) => <><span className="block">{a.title}</span><span className="block text-[13px] font-normal text-muted">{a.audience}</span></> },
              { key: "when", label: "When", cell: (a) => <span className="text-muted">{stamp(a.when)}</span> },
              { key: "reach", label: "Reach", cell: (a) => (a.seen === undefined ? peopleText(a.people) : `Seen by ${a.seen} of ${a.people}`) },
              { key: "state", label: "State", end: true, cell: (a) => <State of={a.state} /> },
            ]} />
        )}</Loaded>
      </Card>
      {list.data && <Pager data={list.data} onPage={(n) => set({ page: n })} />}
      <Details row={list.data?.rows.find((a) => a.id === open)} write={write} onClose={() => set({ open: "", page })} onStop={stop} />
      <Confirm ask={ask} onDone={(yes) => { setAsk(null); if (yes) { set({ open: "", page }); list.reload(); } }} />
      {note}
    </div>
  );
}

export default function AnnouncementsPage() {
  return <Suspense fallback={<Loading />}><Announcements /></Suspense>;
}
