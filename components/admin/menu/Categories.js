"use client";

import { useEffect, useRef, useState } from "react";
import { send, useAction } from "@/components/console/api";
import Icon from "@/components/console/Icon";
import { Button, Input, Panel, Problem } from "@/components/console/kit";
import { MAX } from "@/modules/menu/rules";

const API = "/api/admin/menu/categories";
const square = "grid h-11 w-11 place-items-center rounded-xl border border-line text-ink transition-colors hover:border-ink/25 disabled:opacity-40";

// The categories in the order guests see them. A tap on one opens what can be done with it.
export default function Categories({ list, open, onClose, onChanged }) {
  const [at, setAt] = useState(null);
  const [name, setName] = useState("");
  const [added, setAdded] = useState("");
  const act = useAction();
  const pressed = useRef(null); // a moved row keeps the keyboard where it was
  useEffect(() => { if (!act.busy) { pressed.current?.focus(); pressed.current = null; } }, [act.busy]);

  const change = (path, method, body) => act.run(async () => { await send(`${API}${path}`, { method, body }); await onChanged(); });
  const show = (c) => { act.setError(""); setAt(c.id === at ? null : c.id); setName(c.label); };
  const move = (from, to) => (e) => {
    pressed.current = e.currentTarget;
    const order = list.map((c) => c.id);
    order.splice(to, 0, order.splice(from, 1)[0]);
    change("", "PATCH", { order });
  };
  const rename = async (e) => { e.preventDefault(); if (await change(`/${at}`, "PATCH", { label: name })) setAt(null); };
  const add = async (e) => { e.preventDefault(); if (await change("", "POST", { label: added })) setAdded(""); };

  return (
    <Panel open={open} onClose={onClose} title="Categories" note="In the order guests see them.">
      {act.error && <Problem error={act.error} className="mb-4" />}
      <ul className="divide-y divide-line/60">
        {list.map((c, i) => (
          <li key={c.id}>
            <button type="button" aria-expanded={at === c.id} onClick={() => show(c)} className="flex min-h-14 w-full items-center justify-between gap-4 text-left text-sm">
              <span className="font-bold [overflow-wrap:anywhere]">{c.label}</span>
              <span className="shrink-0 text-[13px] text-muted">{c.items === 1 ? "1 item" : `${c.items} items`}</span>
            </button>
            {at === c.id && (
              <form onSubmit={rename} className="space-y-3 pb-5">
                <Input aria-label="Name" required maxLength={MAX.category} value={name} onChange={(e) => setName(e.target.value)} />
                <div className="flex items-center gap-2">
                  <button type="button" aria-label={`Move ${c.label} up`} disabled={act.busy || i === 0} onClick={move(i, i - 1)} className={square}><Icon name="up" size={18} /></button>
                  <button type="button" aria-label={`Move ${c.label} down`} disabled={act.busy || i === list.length - 1} onClick={move(i, i + 1)} className={square}><Icon name="down" size={18} /></button>
                  <span className="flex-1" />
                  {!c.items && <Button tone="danger" disabled={act.busy} onClick={() => change(`/${c.id}`, "DELETE")}>Delete</Button>}
                  <Button type="submit" busy={act.busy} busyText="Saving…" disabled={name.trim() === c.label}>Rename</Button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="mt-5 flex gap-2 border-t border-line/60 pt-5">
        <Input aria-label="New category" placeholder="New category" required maxLength={MAX.category} value={added} onChange={(e) => setAdded(e.target.value)} />
        <Button type="submit" tone="plain" disabled={act.busy}>Add</Button>
      </form>
    </Panel>
  );
}
