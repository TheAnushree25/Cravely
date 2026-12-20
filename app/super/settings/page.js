"use client";

import { useState } from "react";
import { send, useAction, useApi } from "@/components/console/api";
import { Button, Card, Check, Field, Input, Loaded, More, PageHead, Panel, Problem, Select, Textarea, useNote } from "@/components/console/kit";

const days = (n) => `${n} ${Number(n) === 1 ? "day" : "days"}`;
const number = (min, max) => ({ type: "number", inputMode: "numeric", min, max, required: true });

// The groups of settings: how each one reads in the list, and the fields behind it.
const GROUPS = [
  {
    id: "invoice", title: "Invoices", about: "Goes on every invoice you send to a café.",
    sum: (f) => `${f.issuer}, ${f.taxPct}% GST, ${f.dueDays ? `${days(f.dueDays)} to pay` : "due at once"}`,
    fields: [
      ["issuer", "Your company", { required: true, maxLength: 120 }],
      ["address", "Address", { as: "area", rows: 3, maxLength: 300 }],
      ["gstin", "GSTIN", { maxLength: 15 }, "15 letters and digits. Leave it empty if you have none."],
      ["instructions", "How to pay", { as: "area", rows: 3, maxLength: 600 }, "Your bank details or UPI address."],
      ["dueDays", "Days to pay", number(0, 90)],
    ],
    rare: [["taxPct", "GST in percent", number(0, 28)], ["prefix", "Invoice numbers start with", { required: true, maxLength: 6 }]],
  },
  {
    id: "newCafe", title: "New cafés", about: "What a café starts with. Cafés you already have don't change.",
    sum: (f, data) => `${data.plans.find((p) => p.code === f.planCode)?.name || "No"} plan, ${f.trialDays ? `${days(f.trialDays)} free` : "no free trial"}`,
    fields: [
      ["planCode", "Plan", { as: "plan", required: true }],
      ["trialDays", "Free days to try it", number(0, 90)],
      ["gstRate", "GST on food in percent", number(0, 28)],
      ["loyaltyEarnRate", "Points for every ₹100", number(0, 100)],
    ],
  },
  {
    id: "ai", title: "AI", about: "Used by every café that has no AI account of its own.",
    sum: (f, { key }) => key.set ? `${f.model}, key ending in ${key.last4 || "unknown"}` : key.onServer ? "Uses the key on the server" : "Off, no key yet",
    fields: [
      ["baseUrl", "Address", { type: "url", required: true, maxLength: 300, spellCheck: false }, "The provider's https address."],
      ["model", "Model", { required: true, maxLength: 120, spellCheck: false }],
    ],
  },
  {
    id: "support", title: "Contact", about: "Where cafés and visitors reach you.",
    sum: (f) => [f.phone, f.email].filter(Boolean).join(", ") || "Not set",
    fields: [["phone", "Phone", { type: "tel", maxLength: 20 }], ["email", "Email", { type: "email", maxLength: 190 }]],
  },
];

function Control({ as, plans, ...rest }) {
  if (as === "area") return <Textarea {...rest} />;
  if (as !== "plan") return <Input autoComplete="off" {...rest} />;
  const known = plans.some((p) => p.code === rest.value);
  return <Select {...rest} value={known ? rest.value : ""}>{!known && <option value="">Choose a plan</option>}{plans.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</Select>;
}

function KeyField({ state, value, onChange, remove, onRemove }) {
  const hint = !state.set ? "Stored encrypted. It is never shown again."
    : state.readable ? `A key ending in ${state.last4} is saved. Leave this empty to keep it.` : "The saved key can't be read any more. Enter it again.";
  return (
    <>
      <Field label="Key" hint={hint}><Input type="password" autoComplete="new-password" value={value} onChange={(e) => onChange(e.target.value)} disabled={remove} maxLength={400} spellCheck={false} /></Field>
      {state.set && <More><Check label="Remove the saved key" checked={remove} onChange={(e) => onRemove(e.target.checked)} /></More>}
    </>
  );
}

function Edit({ group, data, onClose, onDone }) {
  const { rev, fields } = data.groups[group.id];
  const [form, setForm] = useState(fields);
  const [key, setKey] = useState("");
  const [removeKey, setRemoveKey] = useState(false);
  const [tried, setTried] = useState(null);
  const save = useAction(), test = useAction();
  const ai = group.id === "ai";
  const set = (name, value) => { setTried(null); setForm({ ...form, [name]: value }); };
  const submit = (e) => {
    e.preventDefault();
    save.run(async () => { await send("/api/super/settings", { body: { group: group.id, rev, fields: { ...form, ...(ai ? { key, removeKey } : {}) } } }); onDone(`${group.title} saved`); });
  };
  const tryIt = () => { setTried(null); test.run(async () => setTried(await send("/api/super/ai", { body: { apiKey: key, baseUrl: form.baseUrl, model: form.model } }))); };
  const row = ([name, label, props, hint]) => (
    <Field key={name} label={label} hint={hint}><Control {...props} plans={props.as === "plan" ? data.plans : undefined} value={form[name]} onChange={(e) => set(name, e.target.value)} /></Field>
  );
  return (
    <Panel open onClose={onClose} title={group.title} note={group.about}
      footer={<>{ai && <Button tone="plain" busy={test.busy} busyText="Testing…" disabled={removeKey} onClick={tryIt}>Test</Button>}<Button type="submit" form="settings" busy={save.busy}>Save</Button></>}>
      <form id="settings" onSubmit={submit} className="space-y-5">
        {group.fields.map(row)}
        {ai && <KeyField state={data.key} value={key} onChange={(v) => { setTried(null); setKey(v); }} remove={removeKey} onRemove={setRemoveKey} />}
        {group.rare && <More>{group.rare.map(row)}</More>}
        {tried?.ok && <p role="status" className="rounded-xl bg-green-50 px-4 py-3 text-sm font-medium text-green-800">It works. {tried.model} answered.</p>}
        {tried && !tried.ok && <Problem error={`It didn't work. ${tried.error}`} />}
        <Problem error={save.error || test.error} />
      </form>
    </Panel>
  );
}

export default function SettingsPage() {
  const settings = useApi("/api/super/settings");
  const [openId, setOpenId] = useState(null);
  const [note, say] = useNote();
  const open = GROUPS.find((g) => g.id === openId);
  return (
    <div className="max-w-3xl">
      <PageHead title="Settings" />
      <Loaded of={settings}>{(data) => <>
        <Card flush>
          <ul className="divide-y divide-line/60">
            {GROUPS.map((g) => (
              <li key={g.id}>
                <button type="button" onClick={() => setOpenId(g.id)} className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-canvas/70">
                  <span className="min-w-0"><span className="block font-serif text-lg font-medium">{g.title}</span><span className="mt-0.5 block text-sm text-muted [overflow-wrap:anywhere]">{g.sum(data.groups[g.id].fields, data)}</span></span>
                  <span className="shrink-0 text-sm font-bold text-brand-dark">Change</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <div className="mt-6">
          <More label="Set on the server">
            <dl className="divide-y divide-line/60 text-sm">
              {data.fixed.map((f) => <div key={f.label} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-2.5"><dt className="text-muted">{f.label}</dt><dd className="font-semibold [overflow-wrap:anywhere]">{f.value}</dd></div>)}
            </dl>
          </More>
        </div>
        {open && <Edit key={open.id} group={open} data={data} onClose={() => setOpenId(null)} onDone={(text) => { setOpenId(null); settings.reload(); say(text); }} />}
      </>}</Loaded>
      {note}
    </div>
  );
}
