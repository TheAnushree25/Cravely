"use client";

import Link from "next/link";
import { useState } from "react";
import Usage from "@/app/admin/subscription/Usage";
import { queryString, send, useAction, useApi } from "@/components/console/api";
import { Button, Check, Field, Input, Loaded, More, Panel, Pill, Problem, Select, Textarea } from "@/components/console/kit";
import { formatINR } from "@/lib/menu";
import { CYCLES, fullDay, nextStep, SUB_STATE } from "@/modules/platform/billingRules";
import { addDays, todayIst } from "@/modules/shared/time";

const STEPS = {
  change: { title: "Change plan", yes: "Save", done: "The plan is changed" },
  start: { title: "Start a subscription", yes: "Start", done: "The subscription has started" },
  restart: { title: "Restart", yes: "Restart", done: "The subscription runs again" },
  activate: { title: "Start paying", yes: "Start paying", done: "The café is paying from today" },
  trial: { title: "Give more time", yes: "Save", done: "The trial is longer now" },
  cancel: { title: "Cancel subscription", yes: "Cancel subscription", tone: "danger", done: "The subscription is cancelled" },
};
// What can happen next, the likeliest first.
const TRIAL = ["activate", "trial", "change"];
const NEXT = { trialing: TRIAL, trial_over: TRIAL, active: ["change"], past_due: ["change"], cancelled: ["restart"] };

function Details({ data, onCancel }) {
  const s = data.subscription;
  if (!s) return <p className="text-sm">This café has no subscription yet.</p>;
  return (
    <div className="space-y-7">
      <div>
        <p className="font-serif text-[40px] font-medium leading-none tracking-tight tabular-nums">{formatINR(s.monthly)}</p>
        <p className="mt-2.5 text-sm text-muted">a month for {s.plan}{s.cycle === "annual" && `, ${formatINR(s.bill)} billed once a year`}</p>
        {s.addOns.length > 0 && <p className="mt-1 text-sm text-muted">With {s.addOns.map((a) => `${a.name} (${formatINR(a.price)})`).join(", ")}</p>}
        <p className="mt-5 flex flex-wrap items-center gap-3 text-sm"><Pill tone={SUB_STATE[s.state].tone}>{SUB_STATE[s.state].label}</Pill>{nextStep(s)}</p>
      </div>
      <div className="border-t border-line/60 pt-6"><Usage usage={data.usage} /></div>
      <div>
        <Link href={`/super/billing${queryString({ q: data.cafe.name, state: "all" })}`} className="inline-flex min-h-11 items-center text-sm font-bold text-brand-dark hover:underline">See its invoices</Link>
        {data.history.length > 0 && (
          <More label="What happened so far">
            <ul className="space-y-4 text-sm">
              {data.history.map((h) => <li key={h.id}><p className="font-semibold">{h.what}</p><p className="text-[13px] text-muted">{fullDay(h.at)}{h.by && `, ${h.by}`}{(h.meta.reason || h.meta.note) && `. ${h.meta.reason || h.meta.note}`}</p></li>)}
            </ul>
          </More>
        )}
        {onCancel && s.state !== "cancelled" && <Button tone="quiet" small className="-ml-3 mt-2" onClick={onCancel}>Cancel subscription</Button>}
      </div>
    </div>
  );
}

// Plan, cycle, price and add-ons. What the café already has keeps the price it agreed to.
function Terms({ data, form, put, starting }) {
  const s = data.subscription;
  const plan = data.plans.find((p) => p.code === form.planCode);
  const kept = s?.addOns || [];
  const offers = [...kept, ...(plan?.addOns || []).filter((a) => !kept.some((k) => k.key === a.key))];
  const usual = (code, cycle) => {
    const p = data.plans.find((x) => x.code === code);
    return s && code === s.planCode && cycle === s.cycle ? s.price : cycle === "annual" ? p.yearly : p.price;
  };
  const choose = (part) => { const next = { ...form, ...part }; put({ ...part, price: usual(next.planCode, next.cycle) }); };
  const flip = (key) => put({ addOns: form.addOns.includes(key) ? form.addOns.filter((k) => k !== key) : [...form.addOns, key] });
  const total = (Number(form.price) || 0) + offers.filter((a) => form.addOns.includes(a.key)).reduce((sum, a) => sum + a.price, 0);
  return (
    <>
      <Field label="Plan"><Select value={form.planCode} onChange={(e) => choose({ planCode: e.target.value })}>{data.plans.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</Select></Field>
      <Field label="Paid"><Select value={form.cycle} onChange={(e) => choose({ cycle: e.target.value })}>{Object.entries(CYCLES).map(([id, c]) => <option key={id} value={id}>{c.label}</option>)}</Select></Field>
      {starting ? <Field label="Free trial, in days" hint="0 if it pays from today."><Input inputMode="numeric" value={form.trialDays} onChange={(e) => put({ trialDays: e.target.value })} required /></Field> : <>
        <Field label="Price a month"><Input inputMode="numeric" value={form.price} onChange={(e) => put({ price: e.target.value })} required /></Field>
        {offers.length > 0 && <fieldset><legend className="text-sm font-semibold">Add-ons</legend>{offers.map((a) => <Check key={a.key} label={`${a.name}, ${formatINR(a.price)}`} checked={form.addOns.includes(a.key)} onChange={() => flip(a.key)} />)}</fieldset>}
        <p className="border-t border-line/60 pt-5 text-sm"><strong>{formatINR(total)} a month</strong>{form.cycle === "annual" && `, ${formatINR(total * 12)} a year`}. The next invoice uses this price.</p>
      </>}
    </>
  );
}

function Fields({ step, data, form, put }) {
  const s = data.subscription;
  if (step === "activate") return <p className="text-sm leading-relaxed">From today {data.cafe.name} pays {formatINR(s.monthly)} a month for {s.plan}. You can send the first invoice right after this.</p>;
  if (step === "trial") return <Field label="The trial ends on"><Input type="date" min={addDays(todayIst(), 1)} value={form.until} onChange={(e) => put({ until: e.target.value })} required /></Field>;
  if (step === "cancel") {
    return (
      <>
        <p className="text-sm leading-relaxed">No more invoices go out. {data.cafe.name} stays open to guests until you suspend it, and you can restart the subscription later.</p>
        <Field label="Why"><Textarea rows={3} maxLength={300} value={form.reason} onChange={(e) => put({ reason: e.target.value })} required /></Field>
      </>
    );
  }
  return <Terms data={data} form={form} put={put} starting={step === "start"} />;
}

const formFor = ({ subscription: s, plans }) => ({
  planCode: s?.planCode || plans[0]?.code, cycle: s?.cycle || "monthly", price: s?.price ?? "", addOns: (s?.addOns || []).map((a) => a.key), trialDays: 0,
  until: addDays(todayIst(), 14), reason: "",
});

// One café's subscription: what it has, and one step at a time to change it.
export default function Subscription({ id, canWrite, onClose, onChanged }) {
  const url = `/api/super/billing/subscriptions/${encodeURIComponent(id)}`;
  const sub = useApi(url);
  const [step, setStep] = useState(null);
  const [form, setForm] = useState(null);
  const act = useAction();
  const data = sub.data, s = data?.subscription;
  const open = (next) => { act.setError(""); setForm(formFor(data)); setStep(next); };
  const submit = (e) => {
    e.preventDefault();
    act.run(async () => {
      await send(url, { body: { ...form, step, version: s?.version } });
      await sub.reload();
      setStep(null); onChanged(STEPS[step].done);
    });
  };
  const [first, ...rest] = data && canWrite ? (s ? NEXT[s.state] : ["start"]) : [];

  return (
    <Panel open onClose={onClose} title={step ? STEPS[step].title : data?.cafe.name || "Subscription"} note={step ? data.cafe.name : undefined}
      footer={step
        ? <><Button tone="plain" disabled={act.busy} onClick={() => setStep(null)}>Back</Button><Button type="submit" form="subscription" tone={STEPS[step].tone} busy={act.busy}>{STEPS[step].yes}</Button></>
        : first && <>{rest.map((name) => <Button key={name} tone="plain" onClick={() => open(name)}>{STEPS[name].title}</Button>)}<Button onClick={() => open(first)}>{STEPS[first].title}</Button></>}>
      <Loaded of={sub}>{() => step ? (
        <form id="subscription" onSubmit={submit} className="space-y-5">
          {act.error && <Problem error={act.error} />}
          <Fields step={step} data={data} form={form} put={(part) => setForm((f) => ({ ...f, ...part }))} />
        </form>
      ) : <Details data={data} onCancel={canWrite ? () => open("cancel") : undefined} />}</Loaded>
    </Panel>
  );
}
