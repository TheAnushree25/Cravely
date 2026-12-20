"use client";

import { useState } from "react";
import { send, useAction, useApi } from "@/components/console/api";
import { Button, Field, Input, LinkButton, Loaded, More, Panel, Problem, Select, Textarea } from "@/components/console/kit";
import { useGrant } from "@/components/console/Shell";
import { dueState, dueText, OPEN_STAGES, sourceLabel, STAGES, stageLabel } from "@/modules/platform/leadRules";
import { addDays, stamp, todayIst } from "@/modules/shared/time";
import Facts from "../cafes/Facts";

const link = "text-brand-dark underline-offset-2 hover:underline";
const Title = ({ children }) => <h3 className="font-sans text-[13px] font-semibold text-muted">{children}</h3>;

// What to do next comes first: it is the reason why somebody opens a lead.
function NextStep({ lead, canWrite, busy, change }) {
  const [form, setForm] = useState(null); // null: not being changed
  const planned = { nextStep: lead.nextStep, remindOn: lead.remindAt ? todayIst(lead.remindAt) : "" };
  const typed = form || planned, today = todayIst(), due = dueState(lead);
  const set = (key) => ({ value: typed[key], onChange: (e) => setForm({ ...typed, [key]: e.target.value }) });
  const save = async (next) => { if (await change({ change: "next", ...next })) setForm(null); };

  if (lead.nextStep && !form) {
    return (
      <section>
        <Title>Next step</Title>
        <p className="mt-1 font-serif text-2xl leading-snug [overflow-wrap:anywhere]">{lead.nextStep}</p>
        {due && <p className={`mt-1 text-sm ${due === "overdue" ? "font-bold text-error" : due === "today" ? "font-bold" : "text-muted"}`}>{dueText(lead)}</p>}
        {canWrite && (
          <div className="mt-3 flex gap-2">
            <Button tone="plain" small disabled={busy} onClick={() => save({ nextStep: "", remindOn: "" })}>Done</Button>
            <Button tone="quiet" small disabled={busy} onClick={() => setForm(planned)}>Change</Button>
          </div>
        )}
      </section>
    );
  }
  if (!canWrite) return <section><Title>Next step</Title><p className="mt-1 text-[15px]">Nothing planned</p></section>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(typed); }} className="space-y-4">
      <Field label="Next step"><Input {...set("nextStep")} required maxLength={160} placeholder="Call back about the demo" autoComplete="off" /></Field>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="By when" className="min-w-40 grow"><Input type="date" min={today} max={addDays(today, 366)} {...set("remindOn")} /></Field>
        <Button type="submit" tone="plain" disabled={busy}>Save</Button>
        {lead.nextStep && <Button tone="quiet" onClick={() => setForm(null)}>Cancel</Button>}
      </div>
    </form>
  );
}

function Contact({ lead, canWrite }) {
  const digits = lead.phone.replace(/\D/g, "").replace(/^0+/, "");
  const chat = `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`, call = `tel:${lead.phone.replace(/[^\d+]/g, "")}`;
  const rows = [
    lead.cafe && ["Contact", lead.name],
    lead.phone && ["Phone", canWrite ? (
      <span key="phone" className="flex flex-wrap justify-end gap-x-4">
        <a className={link} href={call}>{lead.phone}</a><a className={link} href={chat} target="_blank" rel="noreferrer">WhatsApp</a>
      </span>
    ) : lead.phone],
    lead.email && ["Email", canWrite ? <a key="email" className={link} href={`mailto:${lead.email}`}>{lead.email}</a> : lead.email],
    lead.city && ["City", lead.city],
  ];
  return <Facts rows={rows.filter(Boolean)} />;
}

function Placing({ lead, busy, change, askWhy }) {
  const move = (stage) => (stage === "lost" ? askWhy("lost") : change({ change: "stage", stage }));
  const known = !lead.assigneeId || lead.people.some((p) => p.id === lead.assigneeId);
  return (
    <div className="grid grid-cols-2 gap-4">
      <Field label="Stage">
        <Select value={lead.stage} disabled={busy} onChange={(e) => move(e.target.value)}>
          {OPEN_STAGES.map((s) => <option key={s} value={s}>{STAGES[s].label}</option>)}<option value="lost">Lost…</option>
        </Select>
      </Field>
      <Field label="Looked after by">
        <Select value={lead.assigneeId || ""} disabled={busy} onChange={(e) => change({ change: "assign", assigneeId: e.target.value })}>
          <option value="">Nobody yet</option>
          {!known && <option value={lead.assigneeId}>{lead.assignee}, no longer here</option>}
          {lead.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </Field>
    </div>
  );
}

function History({ lead, canWrite, onAdded }) {
  const [body, setBody] = useState("");
  const act = useAction();
  const add = (e) => {
    e.preventDefault();
    act.run(async () => { await send(`/api/super/leads/${lead.id}/notes`, { body: { body } }); setBody(""); await onAdded(); });
  };
  return (
    <section>
      {canWrite && (
        <form onSubmit={add} className="mb-2 space-y-3">
          <Field label="Notes" error={act.error}><Textarea rows={2} required maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
          {body.trim() && <Button type="submit" tone="plain" small busy={act.busy}>Add note</Button>}
        </form>
      )}
      <ol aria-label="History" className="divide-y divide-line/60 text-sm">
        {lead.notes.map((n) => (
          <li key={n.id} className="py-3 [overflow-wrap:anywhere]">
            <p className={n.kind === "note" ? "whitespace-pre-line text-[15px]" : ""}>{n.body}</p>
            <p className="mt-0.5 text-[13px] text-muted">{[n.author, stamp(n.createdAt)].filter(Boolean).join(", ")}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Why({ to, busy, error, onClose, onSave }) {
  const [reason, setReason] = useState("");
  const lost = to === "lost";
  return (
    <Panel small open onClose={onClose} title={lost ? "Mark as lost?" : "Open it again?"}
      footer={<><Button tone="plain" onClick={onClose}>Cancel</Button><Button type="submit" form="why" busy={busy}>{lost ? "Mark as lost" : "Open again"}</Button></>}>
      <form id="why" onSubmit={(e) => { e.preventDefault(); onSave({ change: "stage", stage: to, reason }); }}>
        <Field label={lost ? "Why didn't it work out?" : "What changed?"} error={error}>
          <Textarea rows={3} required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </form>
    </Panel>
  );
}

const Words = ({ title, children, className = "text-[15px]" }) => (
  <section><Title>{title}</Title><p className={`mt-1 whitespace-pre-line [overflow-wrap:anywhere] ${className}`}>{children}</p></section>
);

export default function Lead({ id, onClose, onChanged }) {
  const url = `/api/super/leads/${encodeURIComponent(id)}`, lead = useApi(url), act = useAction();
  const mayWrite = useGrant("leads", true), maySetUp = useGrant("cafes", true), seesCafes = useGrant("cafes");
  const [why, setWhy] = useState("");
  const l = lead.data, open = !!l && OPEN_STAGES.includes(l.stage), canWrite = mayWrite && l?.stage !== "won";
  const refresh = () => { onChanged(); return lead.reload(); };

  // Somebody else was faster: show what they did and keep what was typed here.
  const change = (body) => act.run(async () => {
    let refused = null;
    try { await send(url, { method: "PATCH", body: { ...body, version: l.version } }); } catch (e) { if (e.status !== 409) throw e; refused = e; }
    await refresh();
    if (refused) throw refused;
  });
  const askWhy = (to) => { act.setError(""); setWhy(to); };
  const saveWhy = async (body) => { if (await change(body)) setWhy(""); };

  return (
    <>
      <Panel open onClose={onClose} title={l ? l.cafe || l.name || "No name" : "Lead"} note={l && stageLabel(l.stage)}
        footer={open && maySetUp ? <LinkButton href={`/super/cafes/new?lead=${l.id}`}>Set up this café</LinkButton>
          : l?.stage === "won" && l.tenantId && seesCafes ? <LinkButton href={`/super/cafes/${l.tenantId}`}>Open the café</LinkButton>
          : l?.stage === "lost" && canWrite ? <Button onClick={() => askWhy("contacted")}>Open again</Button> : null}>
        <Loaded of={lead}>{(data) => (
          <div className="space-y-7">
            {!why && <Problem error={act.error} />}
            {open && <NextStep lead={data} canWrite={canWrite} busy={act.busy} change={change} />}
            {data.stage === "lost" && data.lostReason && <Words title="Why it was lost" className="font-serif text-2xl leading-snug">{data.lostReason}</Words>}
            <Contact lead={data} canWrite={mayWrite} />
            {data.message && <Words title="What they wrote">{data.message}</Words>}
            {open && canWrite && <Placing lead={data} busy={act.busy} change={change} askWhy={askWhy} />}
            <History lead={data} canWrite={canWrite} onAdded={refresh} />
            <More label="Where it came from">
              <Facts rows={[
                ["Source", sourceLabel(data.source)], ["Came in", stamp(data.createdAt)],
                ...(open && canWrite ? [] : [["Looked after by", data.assignee || "Nobody"]]),
                ...(data.consent ? [["May be contacted", "Yes, agreed in the form"]] : []),
              ]} />
            </More>
          </div>
        )}</Loaded>
      </Panel>
      {why && <Why to={why} busy={act.busy} error={act.error} onClose={() => askWhy("")} onSave={saveWhy} />}
    </>
  );
}
