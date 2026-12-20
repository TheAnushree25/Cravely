"use client";

import { useEffect, useState } from "react";
import { Select } from "./kit";
import { useMe } from "./Shell";

const KEY = "cravely:outlet";

// The outlet a till, a kitchen screen or an order list belongs to. The choice stays on this
// device, so every service screen opens at the same outlet. With one outlet there is nothing
// to choose: `picker` is null.   const [branchId, picker] = useOutlet()
export function useOutlet({ all = false } = {}) {
  const { branches } = useMe();
  const [picked, setPicked] = useState(null);
  useEffect(() => {
    let kept = "";
    try { kept = new URLSearchParams(window.location.search).get("branchId") || localStorage.getItem(KEY) || ""; } catch { /* private window */ }
    setPicked(branches.some((b) => b.id === kept) ? kept : "");
  }, [branches]);
  const value = picked === null ? null : picked || (all && branches.length > 1 ? "" : branches[0]?.id || "");
  const choose = (id) => { setPicked(id); try { localStorage.setItem(KEY, id); } catch { /* fine */ } };
  return [value, branches.length < 2 ? null : (
    <Select key="outlet" aria-label="Outlet" value={value || ""} onChange={(e) => choose(e.target.value)} className="!w-auto max-w-full">
      {all && <option value="">All outlets</option>}
      {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
    </Select>
  )];
}

// Words that say how long ago something was, kept fresh: re-renders every `seconds`.
export function useNow(seconds = 20) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), seconds * 1000); return () => clearInterval(t); }, [seconds]);
  return now;
}
