"use client";

import { useState } from "react";
import { send, useAction, useApi } from "@/components/console/api";
import { Button, buttonClass, Check, Empty, Field, Input, Loaded, More, PageHead, Panel, Pill, Problem, useNote } from "@/components/console/kit";
import { useGrant } from "@/components/console/Shell";
import { formatINR } from "@/lib/menu";
import { outletsText, peopleText } from "@/modules/platform/billingRules";

const cafes = (n) => `${n} ${n === 1 ? "café" : "cafés"}`;

// `first` is the plan new cafés get unless another one is chosen (Settings).
function Plan({ plan: p, onEdit }) {
  const facts = [outletsText(p.maxBranches), peopleText(p.maxStaff), ...p.addOns.map((a) => `${a.name} for ${formatINR(a.price)} more`)];
  return (
    <section className={`sheet flex flex-col p-7 ${p.first ? "!bg-accent-tint" : ""}`}>
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h2 className="text-2xl">{p.name}</h2>
        {p.first ? <Pill tone="brand">For new cafés</Pill> : !p.active && <Pill>Not offered</Pill>}
      </div>
      <p className="mt-6 font-serif text-[46px] font-medium leading-none tracking-tight tabular-nums">{formatINR(p.price)}</p>
      <p className="mt-2.5 text-sm text-muted">a month{p.hasYearly && `, or ${formatINR(p.yearly)} paid yearly`}</p>
      <ul className="mt-6 grow divide-y divide-ink/[.08] border-t border-ink/[.08] text-[15px]">{facts.map((f) => <li key={f} className="py-3">{f}</li>)}</ul>
      <div className="mt-5 flex min-h-9 items-center justify-between gap-2">
        <p className="text-sm font-semibold">{cafes(p.cafes)}</p>
        {onEdit && <Button tone="plain" small onClick={onEdit} aria-label={`Edit ${p.name}`}>Edit</Button>}
      </div>
    </section>
  );
}

const formOf = (p) => ({ price: p.price, yearly: p.hasYearly ? p.yearly : "", maxBranches: p.maxBranches ?? "", maxStaff: p.maxStaff ?? "", addOns: p.addOns, active: p.active, note: "" });

function AddOns({ value, onChange }) {
  const put = (i, part) => onChange(value.map((a, n) => (n === i ? { ...a, ...part } : a)));
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">Add-ons and their price a month</legend>
      <div className="space-y-2">
        {value.map((a, i) => (
          <div key={a.key || i} className="flex items-center gap-2">
            <Input aria-label="Name of the add-on" placeholder="Name" value={a.name} maxLength={60} required onChange={(e) => put(i, { name: e.target.value })} />
            <Input aria-label={`Price of ${a.name || "the add-on"}`} placeholder="Price" inputMode="numeric" value={a.price} required onChange={(e) => put(i, { price: e.target.value })} className="!w-24 shrink-0" />
            <Button tone="quiet" small aria-label={`Remove ${a.name || "the add-on"}`} onClick={() => onChange(value.filter((_, n) => n !== i))}>Remove</Button>
          </div>
        ))}
        <Button tone="plain" small onClick={() => onChange([...value, { name: "", price: "" }])}>Add one</Button>
      </div>
    </fieldset>
  );
}

function Changes({ seen }) {
  return (
    <div className="space-y-7 text-sm">
      <dl className="space-y-4">
        {seen.changes.map((c) => <div key={c.what}><dt className="text-muted">{c.what}</dt><dd className="mt-0.5 text-[15px] font-semibold">{c.to}<span className="font-normal text-muted"> instead of {c.from.toLowerCase()}</span></dd></div>)}
      </dl>
      <div className="border-t border-line/60 pt-6">
        <h3 className="font-sans text-[15px] font-bold">{seen.cafes.length ? `${cafes(seen.cafes.length)} on this plan ${seen.cafes.length === 1 ? "keeps its" : "keep their"} price` : "No café is on this plan yet"}</h3>
        <ul className="mt-2 divide-y divide-line/60">
          {seen.cafes.map((c) => (
            <li key={c.id} className="flex justify-between gap-4 py-3">
              <span>{c.name}{c.over && <span className="block text-[13px] text-error">Has {c.over}, more than the new limit</span>}</span>
              <span className="tabular-nums">{formatINR(c.pays)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// First the form, then what it would change and for whom, then it is saved.
function Edit({ plan, onClose, onSaved }) {
  const [form, setForm] = useState(() => formOf(plan));
  const [seen, setSeen] = useState(null);
  const act = useAction();
  const put = (part) => setForm({ ...form, ...part });
  const typed = (key) => ({ value: form[key], onChange: (e) => put({ [key]: e.target.value }) });
  const url = `/api/super/plans/${plan.code}`;
  const look = (e) => { e.preventDefault(); act.run(async () => setSeen(await send(`${url}/preview`, { body: form }))); };
  const save = () => act.run(async () => { await send(url, { method: "PUT", body: { ...form, version: plan.version } }); onSaved(); });
  const back = () => { setSeen(null); act.setError(""); };

  return (
    <Panel open onClose={onClose} title={seen ? `Save ${plan.name}?` : plan.name}
      footer={seen
        ? <><Button tone="plain" disabled={act.busy} onClick={back}>Back</Button><Button busy={act.busy} onClick={save}>Save plan</Button></>
        : <><Button tone="plain" onClick={onClose}>Cancel</Button><Button type="submit" form="plan" busy={act.busy}>Check the change</Button></>}>
      {act.error && <Problem error={act.error} className="mb-5" />}
      {seen ? <Changes seen={seen} /> : (
        <form id="plan" onSubmit={look} className="space-y-5">
          <Field label="Price a month"><Input inputMode="numeric" {...typed("price")} required /></Field>
          <Field label="Price a month, paid yearly" hint="Leave empty if it is the same."><Input inputMode="numeric" {...typed("yearly")} /></Field>
          <Field label="Outlets" hint="Leave empty for no limit."><Input inputMode="numeric" {...typed("maxBranches")} /></Field>
          <Field label="People in the team" hint="Leave empty for no limit."><Input inputMode="numeric" {...typed("maxStaff")} /></Field>
          <More>
            <AddOns value={form.addOns} onChange={(addOns) => put({ addOns })} />
            <Check label="New cafés can choose this plan" checked={form.active} onChange={(e) => put({ active: e.target.checked })} />
            <Field label="Why it changes" hint="Only your team sees this."><Input maxLength={300} {...typed("note")} /></Field>
          </More>
        </form>
      )}
    </Panel>
  );
}

export default function PlansPage() {
  const list = useApi("/api/super/plans");
  const canEdit = useGrant("plans", true);
  const [code, setCode] = useState(null);
  const [note, say] = useNote();
  const open = list.data?.plans.find((p) => p.code === code);
  return (
    <>
      <PageHead title="Plans" note="A new price is for cafés that join later. Everyone else keeps theirs." />
      <Loaded of={list}>{({ plans }) => plans.length ? (
        <div className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">{plans.map((p) => <Plan key={p.code} plan={p} onEdit={canEdit ? () => setCode(p.code) : null} />)}</div>
          <a href="/api/super/plans/export" download className={`${buttonClass("quiet", true)} -ml-3`}>Download CSV</a>
        </div>
      ) : <Empty title="No plans yet">Ask a developer to run scripts/seed-plans.mjs once.</Empty>}</Loaded>
      {open && <Edit key={`${open.code}:${open.version}`} plan={open} onClose={() => setCode(null)} onSaved={() => { setCode(null); list.reload(); say(`${open.name} is saved`); }} />}
      {note}
    </>
  );
}
