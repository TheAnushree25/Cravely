"use client";

import { useState } from "react";
import Icon from "@/components/console/Icon";
import { Button, Field, Panel, Select } from "@/components/console/kit";
import { addDays, todayIst } from "@/modules/shared/time";

export const NO_FILTERS = { q: "", month: "", kind: "", status: "" };
const chip = "min-h-11 rounded-full px-4 text-[15px] font-semibold transition-colors duration-150";
const chipOf = (on) => `${chip} ${on ? "bg-ink text-white" : "bg-ink/[.05] hover:bg-ink/10"}`;

// This month and the eleven before it, as { id: "2026-12", label: "December 2026" }.
function months() {
  const list = [];
  for (let first = `${todayIst().slice(0, 7)}-01`; list.length < 12; first = `${addDays(first, -1).slice(0, 7)}-01`) {
    list.push({ id: first.slice(0, 7), label: new Date(`${first}T12:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }) });
  }
  return list;
}

export default function OrderFilters({ value, onChange }) {
  const [more, setMore] = useState(false);
  const set = (key) => (e) => onChange({ ...value, [key]: e.target.value });
  const count = [value.kind, value.status].filter(Boolean).length;
  return (
    <div className="table-flow mt-6 space-y-3">
      <label className="flex min-h-12 items-center gap-3 rounded-2xl bg-ink/[.05] px-4 text-muted focus-within:ring-2 focus-within:ring-brand/30">
        <Icon name="search" />
        <input type="search" value={value.q} onChange={set("q")} maxLength={40} aria-label="Search your orders" placeholder="Dish, outlet or order number" className="min-h-11 w-full bg-transparent text-base text-ink outline-none" />
      </label>
      <div className="flex gap-2">
        <select aria-label="Month" value={value.month} onChange={set("month")} className={`${chipOf(value.month)} pr-2`}>
          <option value="">Any month</option>
          {months().map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
        <button type="button" onClick={() => setMore(true)} className={chipOf(count)}>More filters{count > 0 && ` (${count})`}</button>
      </div>
      <Panel small open={more} onClose={() => setMore(false)} title="More filters" footer={<><Button tone="plain" onClick={() => onChange({ ...value, kind: "", status: "" })}>Clear</Button><Button onClick={() => setMore(false)}>Done</Button></>}>
        <div className="space-y-4">
          <Field label="Where"><Select value={value.kind} onChange={set("kind")}><option value="">Anywhere</option><option value="dinein">At a table</option><option value="pickup">Pickup</option></Select></Field>
          <Field label="Status"><Select value={value.status} onChange={set("status")}><option value="">Any</option><option value="open">In progress</option><option value="completed">Done</option><option value="cancelled">Cancelled</option></Select></Field>
        </div>
      </Panel>
    </div>
  );
}
