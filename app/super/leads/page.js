"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { newKey, queryString, send, useAction, useApi, useSettled } from "@/components/console/api";
import {
  Button, Card, Empty, Field, Input, Loaded, Loading, More, PageHead, Panel, Person, Pill, Problem, Select, Table, Tabs, Textarea, useNote,
} from "@/components/console/kit";
import { useGrant } from "@/components/console/Shell";
import { dueState, dueText, OPEN_STAGES, SOURCES, STAGES, stageLabel } from "@/modules/platform/leadRules";
import { shortDay } from "@/modules/shared/time";
import Pager from "../cafes/Pager";
import useSave from "../cafes/useSave";
import Lead from "./Lead";

const FILTERS = ["stage", "q", "who", "page", "lead"];
const TABS = [["", "Open", "open"], ...Object.entries(STAGES).map(([id, s]) => [id, s.label, id])];

const DUE = { overdue: "font-bold text-error", today: "font-bold text-ink", later: "text-muted" };

function NextStep({ lead }) {
  const due = dueState(lead);
  if (!OPEN_STAGES.includes(lead.stage)) return null;
  if (!lead.nextStep) return <span className="text-muted">Nothing planned</span>;
  return (
    <>
      {lead.nextStep}
      {due && <span className={`block text-[13px] ${DUE[due]}`}>{dueText(lead)}</span>}
    </>
  );
}

const COLUMNS = [
  { key: "cafe", label: "Café", cell: (l) => <Person name={l.cafe || l.name || "No name"} note={[l.cafe && l.name, l.city].filter(Boolean).join(", ")} /> },
  { key: "next", label: "Next step", cell: (l) => <NextStep lead={l} /> },
  { key: "with", label: "Looked after by", cell: (l) => <span className="text-muted">{l.assignee || "Nobody yet"}</span> },
  { key: "stage", label: "Stage", end: true, cell: (l) => <Pill tone={STAGES[l.stage]?.tone}>{stageLabel(l.stage)}</Pill> },
];

function AddLead({ onClose, onDone }) {
  const [form, setForm] = useState({ cafe: "", name: "", phone: "", email: "", city: "", source: "other", message: "", key: "" });
  const s = useSave();
  // Other words make it another lead, so the retry key goes with them.
  const set = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value, key: "" }) });
  const submit = (e) => {
    e.preventDefault();
    const body = { ...form, key: form.key || newKey() };
    setForm(body);
    s.save(async () => onDone((await send("/api/super/leads", { body })).id));
  };
  return (
    <Panel open onClose={onClose} title="New lead"
      footer={<><Button tone="plain" onClick={onClose}>Cancel</Button><Button type="submit" form="new-lead" busy={s.busy}>Add</Button></>}>
      <form id="new-lead" onSubmit={submit} className="space-y-5">
        <Field label="Café" error={s.at("cafe")}><Input {...set("cafe")} required maxLength={120} autoComplete="off" /></Field>
        <Field label="Who to talk to" error={s.at("name")}><Input {...set("name")} required maxLength={80} autoComplete="off" /></Field>
        <Field label="Phone" error={s.at("phone")}><Input type="tel" {...set("phone")} maxLength={24} autoComplete="off" /></Field>
        <Field label="Email" hint="One of the two is enough." error={s.at("email")}>
          <Input type="email" {...set("email")} maxLength={190} autoComplete="off" />
        </Field>
        <More>
          <Field label="City"><Input {...set("city")} maxLength={60} autoComplete="off" /></Field>
          <Field label="How they found us">
            <Select {...set("source")}>{Object.entries(SOURCES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</Select>
          </Field>
          <Field label="What they want"><Textarea {...set("message")} maxLength={1000} /></Field>
        </More>
        <Problem error={s.rest} />
      </form>
    </Panel>
  );
}

// Enquiries from before this list existed. Shown first, so nobody brings in what they don't know.
function OldEnquiries({ onClose, onDone }) {
  const old = useApi("/api/super/leads/import"), act = useAction();
  const count = old.data?.rows.length;
  const bringIn = () => act.run(async () => onDone((await send("/api/super/leads/import")).added));
  return (
    <Panel open onClose={onClose} title="Earlier enquiries" note="They came in through the website before this list existed."
      footer={count > 0 && (
        <><Button tone="plain" onClick={onClose}>Cancel</Button><Button busy={act.busy} onClick={bringIn}>{count === 1 ? "Add it" : `Add all ${count}`}</Button></>
      )}>
      <Problem error={act.error} className="mb-4" />
      <Loaded of={old}>{(data) => (data.rows.length ? (
        <ul className="divide-y divide-line/60 text-sm">
          {data.rows.map((r) => (
            <li key={r.ref} className="flex justify-between gap-4 py-3">
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <span className="font-bold">{r.cafe || r.name || r.email}</span>
                {(r.cafe || r.name) && <span className="block text-[13px] text-muted">{r.email}</span>}
              </span>
              <span className="shrink-0 text-muted">{shortDay(r.at)}</span>
            </li>
          ))}
        </ul>
      ) : <Empty title="They are all in the list" />)}</Loaded>
    </Panel>
  );
}

function Leads() {
  const router = useRouter(), params = useSearchParams(), canWrite = useGrant("leads", true);
  const { lead: open, ...filter } = Object.fromEntries(FILTERS.map((k) => [k, params.get(k) || ""]));
  const go = (next) => router.replace(`/super/leads${queryString({ ...filter, lead: open, ...next })}`, { scroll: false });
  const set = (change) => go({ page: "", ...change });
  const [find, setFind] = useState(filter.q);
  const q = useSettled(find.trim());
  useEffect(() => { if (q !== filter.q) set({ q }); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const [panel, setPanel] = useState("");
  const [note, say] = useNote();
  const board = useApi(`/api/super/leads${queryString(filter)}`);
  const { due = 0, counts, people = [], old = 0 } = board.data || {};
  const finished = (text, next) => { setPanel(""); say(text); board.reload(); if (next) go(next); };

  return (
    <div>
      <PageHead title="Leads" note={due ? `${due} next ${due === 1 ? "step is" : "steps are"} due` : "\u00a0"}>
        {canWrite && <Button onClick={() => setPanel("add")}>Add a lead</Button>}
      </PageHead>
      <div className="mb-4 space-y-3">
        <Tabs label="Stage" items={TABS.map(([id, label, key]) => ({ id, label, count: counts?.[key] }))} value={filter.stage} onChange={(stage) => set({ stage })} />
        <div className="flex flex-wrap gap-2">
          <Input type="search" aria-label="Find a lead" placeholder="Find a lead" value={find} onChange={(e) => setFind(e.target.value)} className="sm:max-w-64" />
          <Select aria-label="Looked after by" value={filter.who} onChange={(e) => set({ who: e.target.value })} className="!w-auto grow sm:grow-0">
            <option value="">Everybody&apos;s leads</option><option value="me">My leads</option><option value="nobody">Nobody&apos;s yet</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </div>
      </div>
      <Card flush>
        <Loaded of={board}>{(data) => (
          <Table label="Leads" rows={data.rows} columns={COLUMNS} onOpen={(l) => go({ lead: l.id })}
            empty={filter.q || filter.who
              ? <Empty title="No lead matches" action={<Button tone="plain" onClick={() => { setFind(""); set({ q: "", who: "" }); }}>Clear the filters</Button>} />
              : filter.stage ? <Empty title={`No lead is at “${stageLabel(filter.stage)}”`} />
              : <Empty title="No open leads">Enquiries from the website arrive here by themselves.</Empty>} />
        )}</Loaded>
      </Card>
      {board.data && <Pager page={board.data.page} pages={board.data.pages} onPage={(page) => go({ page })} />}
      {old > 0 && (
        <p className="mt-5 flex flex-wrap items-center gap-x-2 text-sm text-muted">
          {old === 1 ? "One earlier enquiry isn't" : `${old} earlier enquiries aren't`} in this list.
          <Button tone="quiet" small onClick={() => setPanel("old")}>Have a look</Button>
        </p>
      )}

      {open && <Lead key={open} id={open} onClose={() => go({ lead: "" })} onChanged={board.reload} />}
      {panel === "add" && <AddLead onClose={() => setPanel("")} onDone={(lead) => finished("Lead added", { lead })} />}
      {panel === "old" && <OldEnquiries onClose={() => setPanel("")} onDone={(added) => finished(added === 1 ? "1 lead added" : `${added} leads added`)} />}
      {note}
    </div>
  );
}

export default function LeadsPage() {
  return <Suspense fallback={<Loading />}><Leads /></Suspense>;
}
