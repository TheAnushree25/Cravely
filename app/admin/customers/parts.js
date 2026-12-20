"use client";

import { useEffect, useRef, useState } from "react";
import { newKey, useSettled } from "@/components/console/api";
import Icon from "@/components/console/Icon";
import { Button, Input } from "@/components/console/kit";

// Small pieces the guest screens share: customers, feedback, WhatsApp and shared posts.

// A search box whose text lives in the address. It waits until typing stops, and follows
// when the address changes by itself ("Clear", the back button).
export function Search({ value = "", onChange, ...rest }) {
  const [typed, setTyped] = useState(value);
  const settled = useSettled(typed.trim(), 300), told = useRef(value);
  useEffect(() => { if (value !== told.current) { told.current = value; setTyped(value); } }, [value]);
  // Only when the typing settles: `onChange` is a new function on every draw.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (settled !== told.current) { told.current = settled; onChange(settled); } }, [settled]);
  return <Input type="search" value={typed} maxLength={100} onChange={(e) => setTyped(e.target.value)} className="sm:!w-72" {...rest} />;
}

export function Pages({ page, pages, onChange }) {
  if (pages < 2) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-end gap-2 text-sm text-muted">
      <span className="mr-2 tabular-nums">Page {page} of {pages}</span>
      <Button tone="plain" small disabled={page <= 1} onClick={() => onChange(page - 1)}>Back</Button>
      <Button tone="plain" small disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</Button>
    </nav>
  );
}

export const Stars = ({ value, size = 16 }) => (
  <span role="img" aria-label={`${value} of 5 stars`} className="inline-flex gap-0.5">
    {[1, 2, 3, 4, 5].map((n) => <Icon key={n} name="star" size={size} className={`fill-current ${n <= Math.round(value) ? "text-brand" : "text-line"}`} />)}
  </span>
);

// The same key for as long as the same thing is being sent, so pressing again after a lost
// connection can't do it twice. `renew` after it worked.
export function useRetryKey(content) {
  const kept = useRef({});
  if (kept.current.content !== content) kept.current = { content, key: newKey() };
  return { key: kept.current.key, renew: () => { kept.current = {}; } };
}
