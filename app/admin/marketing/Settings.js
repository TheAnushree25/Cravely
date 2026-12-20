"use client";

import { useState } from "react";
import { send, useAction, useApi } from "@/components/console/api";
import { Button, Check, Field, Input, Loaded, Loading, Panel, Problem, Select } from "@/components/console/kit";

const FREE_TEXT = "only delivers free text to guests who wrote to you in the last 24 hours.";
const WAYS = {
  "": { label: "Not connected, demo mode", fields: [] },
  meta: { label: "WhatsApp Business by Meta", fields: [["phoneId", "Phone number ID", "Digits only"]], key: "Access token", note: `Meta ${FREE_TEXT}` },
  twilio: { label: "Twilio", fields: [["sid", "Account SID", "Starts with AC"], ["from", "Sending number", "+919800000000"]], key: "Auth token", note: `Twilio ${FREE_TEXT}` },
  bsp: { label: "Another provider", fields: [["url", "Address", "https://"]], key: "API key" },
};

function Form({ data, act, onSaved }) {
  const [form, setForm] = useState({ provider: data.provider, fields: data.fields, key: "", live: data.live, orderUpdates: data.orderUpdates, reminders: data.reminders });
  const way = WAYS[form.provider], kept = data.key.set && form.provider === data.provider;
  const flip = (k) => (e) => setForm({ ...form, [k]: e.target.checked });
  const pick = (e) => { const provider = e.target.value; setForm({ ...form, provider, fields: provider === data.provider ? data.fields : {}, key: "", live: !!provider && form.live }); };
  const submit = (e) => { e.preventDefault(); act.run(async () => { await send("/api/wa/settings", { method: "PATCH", body: { ...form, rev: data.rev } }); onSaved(); }); };
  return (
    <form id="whatsapp" onSubmit={submit} className="space-y-5">
      <Field label="Connection" hint={way.note}>
        <Select value={form.provider} onChange={pick}>{Object.entries(WAYS).map(([id, w]) => <option key={id} value={id}>{w.label}</option>)}</Select>
      </Field>
      {way.fields.map(([name, label, placeholder]) => (
        <Field key={name} label={label}>
          <Input required autoComplete="off" spellCheck={false} placeholder={placeholder} value={form.fields[name] || ""} onChange={(e) => setForm({ ...form, fields: { ...form.fields, [name]: e.target.value } })} />
        </Field>
      ))}
      {way.key && (
        <Field label={way.key} hint={!kept ? "Once saved, it can't be read here again." : data.key.last4 ? `Saved, ends in ${data.key.last4}. Leave this empty to keep it.` : "The saved one can't be read any more. Enter it again."}>
          <Input type="password" autoComplete="new-password" required={!kept && form.live} value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} />
        </Field>
      )}
      <div className="divide-y divide-line/60">
        {form.provider && <Check label="Really send messages" hint="While this is off, everything stays in demo mode." checked={form.live} onChange={flip("live")} />}
        <Check label="Order updates" hint="A thank you with the order number after a guest pays." checked={form.orderUpdates} onChange={flip("orderUpdates")} />
        <Check label="Reminders" hint="To guests close to a reward, or not seen for a month. One a week per guest at most." checked={form.reminders} onChange={flip("reminders")} />
      </div>
      <Problem error={act.error} />
    </form>
  );
}

function Test({ to }) {
  const act = useAction(), [sentTo, setSentTo] = useState("");
  const test = () => act.run(async () => { setSentTo(""); setSentTo((await send("/api/wa/test")).to); });
  return (
    <div className="mt-6 border-t border-line/60 pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm text-muted">{sentTo ? `Sent to ${sentTo}. Check your phone.` : to ? `A test goes to your number, ${to}.` : "Add your café's phone number in Settings to send a test."}</p>
        {to && <Button tone="plain" small busy={act.busy} busyText="Sending…" onClick={test}>Send a test</Button>}
      </div>
      <Problem error={act.error} className="mt-3" />
    </div>
  );
}

export default function Settings({ open, onClose, onSaved }) {
  const settings = useApi(open ? "/api/wa/settings" : null), act = useAction();
  // While it opens again, the last answer may be out of date, so wait for the new one.
  const ready = settings.data && !settings.loading;
  return (
    <Panel open={open} onClose={onClose} title="WhatsApp settings" footer={ready && <Button type="submit" form="whatsapp" busy={act.busy}>Save</Button>}>
      {settings.loading ? <Loading /> : (
        <Loaded of={settings}>{(data) => <><Form data={data} act={act} onSaved={onSaved} />{!data.demo && <Test to={data.testTo} />}</>}</Loaded>
      )}
    </Panel>
  );
}
