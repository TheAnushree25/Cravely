"use client";

import { Suspense, useState } from "react";
import { queryString, send, useAction, useApi } from "@/components/console/api";
import { Ranking } from "@/components/console/Chart";
import { Button, Card, Empty, Field, Loaded, Loading, More, PageHead, Panel, Person, Problem, Select, Table, Tabs, Textarea, useNote } from "@/components/console/kit";
import { useMe } from "@/components/console/Shell";
import { ago, stamp, todayIst } from "@/modules/shared/time";
import { Day, Outlet, useAddress } from "../analytics/parts";
import { Pages, Search, Stars } from "../customers/parts";

const stars = (n) => `${n} ${n === 1 ? "star" : "stars"}`;

function Score({ data }) {
  const chart = <Ranking label="Ratings" unit="Ratings" items={data.spread.map((s) => ({ label: stars(s.stars), value: s.count }))} />;
  return (
    <Card>
      <div className="flex items-end gap-4 lg:block">
        <p className="font-serif text-[64px] font-medium leading-none tracking-tight tabular-nums">{data.average === null ? "–" : data.average.toFixed(1)}</p>
        <div className="pb-1 lg:mt-4 lg:pb-0"><Stars value={data.average || 0} size={20} /><p className="mt-1 text-sm text-muted">from {data.total.toLocaleString("en-IN")} {data.total === 1 ? "rating" : "ratings"}</p></div>
      </div>
      {data.total > 0 && <><div className="mt-7 hidden lg:block">{chart}</div><div className="mt-2 lg:hidden"><More label="All ratings">{chart}</More></div></>}
    </Card>
  );
}

const EMPTY = {
  unanswered: ["All answered", "New comments from guests show up here."],
  answered: ["No replies yet", "Comments you replied to are kept here."],
  all: ["No feedback yet", "Guests can rate their order once it is done."],
};

function Inbox({ data, filtered, clear, onOpen }) {
  const { branches } = useMe(), [title, words] = EMPTY[data.view];
  const where = (r) => [branches.length > 1 && r.outlet, r.order ? `Order ${r.order.number}` : "Without an order"].filter(Boolean).join(" · ");
  return (
    <Card flush>
      <Table label="Feedback" rows={data.rows} onOpen={onOpen}
        empty={filtered ? <Empty title="Nothing matches" action={<Button tone="plain" onClick={clear}>Clear the filters</Button>} /> : <Empty title={title}>{words}</Empty>}
        columns={[
          { key: "who", label: "Guest", cell: (r) => <Person name={r.name} note={where(r)} /> },
          { key: "said", label: "Feedback", className: "max-w-md", cell: (r) => <><Stars value={r.rating} />{r.comment && <span className="mt-1 line-clamp-2 text-sm text-ink">{r.comment}</span>}</> },
          { key: "at", label: "When", end: true, cell: (r) => <span className="text-[13px] text-muted">{ago(r.at)}{r.repliedAt && data.view === "all" && <span className="block">Answered</span>}</span> },
        ]} />
    </Card>
  );
}

function Answer({ row, onClose, onDone }) {
  const [words, setWords] = useState(row?.reply || "");
  const act = useAction();
  const submit = (e) => { e.preventDefault(); act.run(async () => { await send(`/api/admin/feedback/${row.id}`, { body: { reply: words, seen: row.repliedAt } }); onDone(); }); };
  return (
    <Panel open={!!row} onClose={onClose} title={row?.name || ""} note={row && [stamp(row.at), row.outlet].filter(Boolean).join(" · ")}
      footer={<Button type="submit" form="reply" busy={act.busy} disabled={!words.trim() || words.trim() === row?.reply}>{row?.reply ? "Save changes" : "Reply"}</Button>}>
      {row && (
        <div className="space-y-6">
          <div>
            <Stars value={row.rating} size={22} />
            {row.comment && <blockquote className="mt-3 whitespace-pre-line font-serif text-xl leading-snug">{row.comment}</blockquote>}
            <p className="mt-3 text-sm text-muted">{row.order ? [`Order ${row.order.number}`, row.order.table && `Table ${row.order.table}`].filter(Boolean).join(" · ") : "Left without an order"}{row.visitor && " · No account"}</p>
          </div>
          <form id="reply" onSubmit={submit}>
            <Field label="Your reply" hint="Kept with your name.">
              <Textarea rows={5} maxLength={500} required value={words} onChange={(e) => setWords(e.target.value)} />
            </Field>
            {row.repliedAt && <p className="mt-2 text-[13px] text-muted">{row.repliedBy} answered {ago(row.repliedAt)}.</p>}
            <Problem error={act.error} className="mt-4" />
          </form>
        </div>
      )}
    </Panel>
  );
}

function Feedback() {
  const [fields, set] = useAddress();
  const [note, say] = useNote();
  const [row, setRow] = useState(null), [more, setMore] = useState(false);
  const { branches } = useMe(), view = fields.view || "unanswered";
  const page = useApi(`/api/admin/feedback${queryString({ ...fields, view })}`), { data } = page;
  const hidden = [fields.branchId, fields.first || fields.last].filter(Boolean).length, filtered = !!(hidden || fields.q || fields.rating);
  const clear = () => set({ q: "", rating: "", branchId: "", first: "", last: "", page: "" });
  return (
    <>
      <PageHead title="Feedback" note="What guests say about their order." />
      <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
        {data ? <Score data={data} /> : <Card><Loading /></Card>}
        <div className="min-w-0 space-y-5">
          <Tabs label="Show" value={view} onChange={(v) => set({ view: v, page: "" })}
            items={[{ id: "unanswered", label: "To answer", count: data?.counts.unanswered }, { id: "answered", label: "Answered" }, { id: "all", label: "All" }]} />
          <div className="flex flex-wrap items-center gap-3">
            <Search aria-label="Search feedback" placeholder="Words, name or order" value={fields.q} onChange={(q) => set({ q, page: "" })} />
            <Select aria-label="Rating" value={fields.rating || ""} onChange={(e) => set({ rating: e.target.value, page: "" })} className="!w-auto flex-1 sm:flex-none">
              <option value="">All ratings</option>
              {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{stars(n)}</option>)}
            </Select>
            <Button tone="plain" onClick={() => setMore(true)}>More filters{hidden ? ` (${hidden})` : ""}</Button>
            {filtered && <Button tone="quiet" onClick={clear}>Clear</Button>}
          </div>
          <Loaded of={page}>{(d) => <><Inbox data={d} filtered={filtered} clear={clear} onOpen={setRow} /><Pages {...d} onChange={(n) => set({ page: n })} /></>}</Loaded>
        </div>
      </div>
      <Answer key={row?.id || "none"} row={row} onClose={() => setRow(null)} onDone={() => { setRow(null); say("Reply saved"); page.reload(); }} />
      <Panel small open={more} onClose={() => setMore(false)} title="More filters" footer={<Button onClick={() => setMore(false)}>Done</Button>}>
        <div className="space-y-4">
          {branches.length > 1 && <div><p className="mb-1.5 text-sm font-semibold">Outlet</p><Outlet value={fields.branchId} onChange={(branchId) => set({ branchId, page: "" })} /></div>}
          <Field label="From"><Day label="From" value={fields.first || ""} max={fields.last || todayIst()} onChange={(first) => set({ first, page: "" })} /></Field>
          <Field label="To"><Day label="To" value={fields.last || ""} min={fields.first} max={todayIst()} onChange={(last) => set({ last, page: "" })} /></Field>
        </div>
      </Panel>
      {note}
    </>
  );
}

export default function FeedbackPage() {
  return <Suspense fallback={<Loading />}><Feedback /></Suspense>;
}
