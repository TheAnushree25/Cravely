"use client";

import { useState } from "react";
import { send, useAction } from "@/components/console/api";
import { Button, Problem } from "@/components/console/kit";

// What was typed into a number field is text, so 10 and "10" count as the same.
const same = (a, b) => JSON.stringify(a, plain) === JSON.stringify(b, plain);
const plain = (key, value) => (typeof value === "number" ? String(value) : value);

// A form that several people may have open at once. Every save carries the revision that was
// read. When somebody else was faster the server answers STALE, and the form offers the
// latest instead of undoing their change. `read` picks the form's fields out of the data.
export function useForm(data, read, { url, method = "PUT", onSaved }) {
  const start = read(data);
  const [form, setForm] = useState(start);
  const [rev, setRev] = useState(data.rev);
  const [stale, setStale] = useState(false);
  const act = useAction();
  // A new revision means a save went through or the latest was loaded: begin again from there.
  if (data.rev !== rev) { setRev(data.rev); setForm(start); setStale(false); act.setError(""); }
  const change = (patch) => setForm((f) => ({ ...f, ...patch }));
  return {
    form, change, stale, busy: act.busy, error: act.error,
    changed: !same(form, start),
    text: (key) => ({ value: form[key], onChange: (e) => change({ [key]: e.target.value }) }),
    tick: (key) => ({ checked: form[key], onChange: (e) => change({ [key]: e.target.checked }) }),
    submit: (e) => {
      e.preventDefault();
      act.run(async () => {
        try { onSaved(await send(url, { method, body: { ...form, rev: data.rev } })); }
        catch (problem) { setStale(problem.data?.code === "STALE"); throw problem; }
      });
    },
  };
}

// Always in reach at the bottom of the screen, with what went wrong right above the button.
export function SaveBar({ form, onLatest }) {
  return (
    <div className="sticky bottom-0 z-10 mt-6 border-t border-line bg-canvas py-4">
      {form.error && <Problem error={form.error} className="mb-3" />}
      {form.stale ? <Button onClick={onLatest}>Load the latest</Button>
        : <Button type="submit" busy={form.busy} busyText="Saving…" disabled={!form.changed}>Save</Button>}
    </div>
  );
}
