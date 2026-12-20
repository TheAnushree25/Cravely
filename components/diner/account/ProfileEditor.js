"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { send } from "@/components/console/api";
import { Button, Check, Field, Input, Panel, Problem, useNote } from "@/components/console/kit";

// The guest's name and how the café may reach them. Only the name and the WhatsApp choice
// can be changed here; the number and the points are the café's to change.
export default function ProfileEditor({ me }) {
  const router = useRouter();
  const [form, setForm] = useState(null); // open while there is one
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, say] = useNote();
  const open = (from) => setForm({ name: from.name, waOptIn: from.waOptIn, profileRev: from.profileRev });

  async function save(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      await send("/api/me", { method: "PATCH", body: form });
      setForm(null);
      say("Saved");
      router.refresh();
    } catch (problem) {
      setError(problem.message);
      if (problem.data?.profile) open(problem.data.profile); // changed on another phone meanwhile
    }
    setBusy(false);
  }
  return (
    <div className="flex items-start justify-between gap-4 pt-8">
      <div className="min-w-0">
        <h1 className="text-[32px] font-medium leading-tight [overflow-wrap:anywhere]">{me.name || "Your account"}</h1>
        {(me.phone || me.email) && <p className="mt-1 text-[15px] text-muted [overflow-wrap:anywhere]">{me.phone || me.email}</p>}
      </div>
      <button type="button" onClick={() => { setError(""); open(me); }} className="min-h-11 shrink-0 text-[15px] font-semibold underline underline-offset-4">Edit</button>
      <Panel small open={!!form} onClose={() => setForm(null)} title="Your details" footer={<><Button tone="plain" onClick={() => setForm(null)}>Cancel</Button><Button type="submit" form="details" busy={busy} busyText="Saving…">Save</Button></>}>
        {form && (
          <form id="details" onSubmit={save} className="table-flow space-y-4">
            <Problem error={error} />
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={80} autoComplete="name" /></Field>
            <Check label="Offers on WhatsApp" hint="The café may write to your number." checked={form.waOptIn} onChange={(e) => setForm({ ...form, waOptIn: e.target.checked })} />
          </form>
        )}
      </Panel>
      {note}
    </div>
  );
}
