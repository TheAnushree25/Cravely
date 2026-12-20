"use client";

import { useState } from "react";
import { send, useAction } from "@/components/console/api";
import { Button, Check, Field, Input, More, Panel, Problem, Select, Textarea } from "@/components/console/kit";
import { AI_PROVIDERS, SWITCHES } from "@/modules/platform/cafeRules";
import useSave from "../useSave";

const Foot = ({ form, busy, onClose, yes = "Save", tone }) => (
  <><Button tone="plain" onClick={onClose}>Cancel</Button><Button type="submit" form={form} busy={busy} tone={tone}>{yes}</Button></>
);

export function EditDetails({ cafe, onClose, onDone }) {
  const { name, storeName, address, phone, email, brandHex, darkHex, rev } = cafe;
  const [form, setForm] = useState({ name, storeName, address, phone, email, brandHex, darkHex, rev });
  const s = useSave();
  const set = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });
  const submit = (e) => {
    e.preventDefault();
    s.save(async () => { await send(`/api/super/tenants/${cafe.id}`, { method: "PATCH", body: form }); onDone("Details saved"); });
  };
  const colour = "!h-12 cursor-pointer !p-1.5";
  return (
    <Panel open onClose={onClose} title="Details" footer={<Foot form="details" busy={s.busy} onClose={onClose} />}>
      <form id="details" onSubmit={submit} className="space-y-5">
        <Field label="Name" error={s.at("name")}><Input {...set("name")} required maxLength={80} /></Field>
        <Field label="Address"><Input {...set("address")} maxLength={160} /></Field>
        <Field label="Phone" hint="Guests see it on the café's page and on receipts." error={s.at("phone")}>
          <Input type="tel" {...set("phone")} maxLength={24} />
        </Field>
        <Field label="Email" error={s.at("email")}><Input type="email" {...set("email")} maxLength={190} /></Field>
        <More label="Colours and receipts" open={!!s.at("brandHex") || !!s.at("darkHex")}>
          <Field label="Name on receipts"><Input {...set("storeName")} maxLength={80} /></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Main colour" error={s.at("brandHex")}><Input type="color" {...set("brandHex")} className={colour} /></Field>
            <Field label="Heading colour" error={s.at("darkHex")}><Input type="color" {...set("darkHex")} className={colour} /></Field>
          </div>
        </More>
        <Problem error={s.rest} />
      </form>
    </Panel>
  );
}

const providerOf = (url) => Object.keys(AI_PROVIDERS).find((id) => AI_PROVIDERS[id].baseUrl === url) || (url ? "other" : "openai");

// The café's own AI account. Its key can be written but never read back.
function OwnAi({ cafe, value, onChange, at }) {
  const test = useAction();
  const [tried, setTried] = useState(null);
  const { own, provider, baseUrl, model, apiKey } = value;
  const set = (change) => { setTried(null); onChange({ ...value, ...change }); };
  const choose = (id) => set({ provider: id, baseUrl: AI_PROVIDERS[id]?.baseUrl || "", model: AI_PROVIDERS[id]?.model || "" });
  const tryIt = () => {
    setTried(null);
    test.run(async () => setTried(await send("/api/super/ai", { body: { tenantId: cafe.id, apiKey, baseUrl, model } })));
  };
  return (
    <>
      <Check label="Use the café's own AI account" hint="Off means it uses ours." checked={own} onChange={(e) => set({ own: e.target.checked })} />
      {own && (
        <div className="space-y-5">
          <Field label="Provider">
            <Select value={provider} onChange={(e) => choose(e.target.value)}>
              {Object.entries(AI_PROVIDERS).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}<option value="other">Another one</option>
            </Select>
          </Field>
          {provider === "other" && (
            <Field label="Address">
              <Input type="url" required value={baseUrl} onChange={(e) => set({ baseUrl: e.target.value })} placeholder="https://" maxLength={300} spellCheck={false} />
            </Field>
          )}
          <Field label="Model" error={at("model")}>
            <Input required value={model} onChange={(e) => set({ model: e.target.value })} maxLength={120} spellCheck={false} />
          </Field>
          <Field label="Key" error={at("apiKey")} hint={cafe.ai.keySet ? "One is saved. Leave this empty to keep it." : "Stored encrypted. It is never shown again."}>
            <Input type="password" autoComplete="new-password" value={apiKey} onChange={(e) => set({ apiKey: e.target.value })} maxLength={400} spellCheck={false} />
          </Field>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Button tone="plain" small busy={test.busy} busyText="Trying…" onClick={tryIt}>Try it</Button>
            <span role="status" className={tried?.ok ? "font-semibold text-green-800" : "text-error"}>
              {tried?.ok ? `${tried.model} answered.` : tried?.error || test.error}
            </span>
          </div>
        </div>
      )}
    </>
  );
}

export function EditSwitches({ cafe, onClose, onDone }) {
  const [on, setOn] = useState(cafe.switches);
  const [ai, setAi] = useState({
    own: cafe.ai.keySet, provider: providerOf(cafe.ai.baseUrl), apiKey: "",
    baseUrl: cafe.ai.baseUrl || AI_PROVIDERS.openai.baseUrl, model: cafe.ai.model || AI_PROVIDERS.openai.model,
  });
  const [aiTouched, setAiTouched] = useState(false); // left alone, the account isn't sent and so isn't checked again
  const s = useSave();
  const submit = (e) => {
    e.preventDefault();
    const body = { switches: on, rev: cafe.rev, ...(aiTouched ? { ai: { own: ai.own, baseUrl: ai.baseUrl, model: ai.model, apiKey: ai.apiKey } } : {}) };
    s.save(async () => { await send(`/api/super/tenants/${cafe.id}`, { method: "PATCH", body }); onDone("Saved"); });
  };
  return (
    <Panel open onClose={onClose} title="Switched on" footer={<Foot form="switches" busy={s.busy} onClose={onClose} />}>
      <form id="switches" onSubmit={submit} className="space-y-5">
        <div className="divide-y divide-line/60">
          {SWITCHES.map(({ key, label, hint }) => (
            <Check key={key} label={label} hint={hint} checked={on[key]} onChange={(e) => setOn({ ...on, [key]: e.target.checked })} />
          ))}
        </div>
        <More label="AI account" open={cafe.ai.keySet}><OwnAi cafe={cafe} value={ai} onChange={(next) => { setAi(next); setAiTouched(true); }} at={s.at} /></More>
        <Problem error={s.rest} />
      </form>
    </Panel>
  );
}

export function Suspend({ cafe, onClose, onDone }) {
  const [reason, setReason] = useState("");
  const s = useSave();
  const submit = (e) => {
    e.preventDefault();
    s.save(async () => { await send(`/api/super/tenants/${cafe.id}/state`, { body: { move: "suspend", reason } }); onDone("The café is suspended"); });
  };
  return (
    <Panel small open onClose={onClose} title={`Suspend ${cafe.name}?`}
      footer={<Foot form="suspend" busy={s.busy} onClose={onClose} yes="Suspend" tone="danger" />}>
      <form id="suspend" onSubmit={submit} className="space-y-4">
        <p className="text-sm leading-relaxed">
          From this moment guests can&apos;t open it, and the team only gets to its plan and support. Nothing is deleted, and you can bring it back.
        </p>
        <Field label="Why" error={s.error}><Textarea rows={3} required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </form>
    </Panel>
  );
}
