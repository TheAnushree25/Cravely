"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { queryString } from "@/components/console/api";
import { Input, Photo, Select, Tabs } from "@/components/console/kit";
import { useMe } from "@/components/console/Shell";
import { RANGES } from "@/modules/reporting/periods";
import { formatPaise } from "@/modules/shared/money";
import { addDays, todayIst } from "@/modules/shared/time";

// What the overview, the analytics pages and the activity log share. Choices live in the
// address, so a view can be shared and the back button works.
export function useAddress() {
  const router = useRouter(), path = usePathname();
  const fields = Object.fromEntries(useSearchParams());
  return [fields, (next) => router.replace(`${path}${queryString({ ...fields, ...next })}`, { scroll: false })];
}

// Charts count in rupees, so their axis reads in round numbers.
export const inRupees = (paise) => (paise === null ? null : paise / 100);
export const money = (rupees) => formatPaise(Math.round(rupees * 100));
export const ordersText = (n) => `${n.toLocaleString("en-IN")} ${n === 1 ? "order" : "orders"}`;

// A day to pick or type. A half-typed year stays in the box until it makes sense.
export function Day({ label, value, onChange, ...rest }) {
  const [typed, setTyped] = useState(value);
  useEffect(() => setTyped(value), [value]);
  const type = (e) => { setTyped(e.target.value); if (e.target.value >= "2000") onChange(e.target.value); };
  return <Input type="date" aria-label={label} value={typed} onChange={type} onBlur={() => setTyped(value)} className="!w-auto min-w-0 flex-1 sm:flex-none" {...rest} />;
}

export function Outlet({ value = "", onChange }) {
  const { branches, everywhere } = useMe();
  if (branches.length < 2) return null;
  return (
    <Select aria-label="Outlet" value={value} onChange={(e) => onChange(e.target.value)} className="sm:!w-52">
      <option value="">{everywhere ? "All outlets" : "All your outlets"}</option>
      {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
    </Select>
  );
}

export function Period({ fields, set, children }) {
  const today = todayIst(), range = fields.range || "30";
  const pick = (id) => set({ range: id, first: id === "own" ? addDays(today, -29) : "", last: id === "own" ? today : "" });
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3">
      <Tabs label="Period" value={range} onChange={pick} items={RANGES.map(([id, label]) => ({ id, label }))} />
      {range === "own" && (
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <Day label="First day" value={fields.first || ""} max={fields.last || today} onChange={(first) => set({ first })} />
          <span className="text-sm text-muted">to</span>
          <Day label="Last day" value={fields.last || ""} min={fields.first} max={today} onChange={(last) => set({ last })} />
        </div>
      )}
      {children}
    </div>
  );
}

// Menu items with their photo, how many were sold and what they brought in.
export const BestSellers = ({ items }) => (
  <ol className="divide-y divide-line/60">
    {items.map((i) => (
      <li key={i.id} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
        <Photo src={i.img} />
        <span className="min-w-0 flex-1 text-sm"><span className="block truncate font-semibold">{i.name}</span><span className="block text-[13px] text-muted">{i.qty ? `${i.qty.toLocaleString("en-IN")} sold` : "None sold"}</span></span>
        {i.qty > 0 && <span className="shrink-0 text-sm font-semibold tabular-nums">{formatPaise(i.salesPaise)}</span>}
      </li>
    ))}
  </ol>
);
