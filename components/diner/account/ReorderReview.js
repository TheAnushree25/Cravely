"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { send } from "@/components/console/api";
import { Button, Loading, Panel, Problem } from "@/components/console/kit";
import { useCart } from "@/components/Providers";
import { keepMissed } from "@/components/diner/orders/missed";
import { formatINR } from "@/lib/menu";

function Line({ line }) {
  const options = [line.size !== "Regular" && line.size, line.milk].filter(Boolean).join(", ");
  return (
    <li className="flex justify-between gap-4 py-3.5 text-[15px]">
      <span className={`min-w-0 [overflow-wrap:anywhere] ${line.qty ? "" : "text-muted"}`}>
        {line.qty || line.wanted} × {line.name}
        {options && <span className="block text-[13px] text-muted">{options}</span>}
        {line.why && <span className="block text-[13px] font-semibold text-error">{line.why}</span>}
      </span>
      <span className="shrink-0 text-right tabular-nums">
        {line.qty ? formatINR(line.now * line.qty) : "Left out"}
        {line.qty > 0 && line.now !== line.was && <span className="block text-[13px] text-muted">was {formatINR(line.was)} each, now {formatINR(line.now)}</span>}
      </span>
    </li>
  );
}

// What ordering the same again would put in the bag today. Nothing changes until the guest agrees.
export default function ReorderReview({ order, onClose }) {
  const router = useRouter();
  const { refreshCart } = useCart();
  const [look, setLook] = useState(null);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const url = `/api/orders/${order.id}/reorder`;

  const preview = useCallback(async (fresh) => {
    setBusy(true); setError("");
    try { setLook(await send(url, { body: { replace: fresh } })); setReplace(fresh); }
    catch (e) { setError(e.message); }
    setBusy(false);
  }, [url]);
  useEffect(() => { preview(false); }, [preview]);

  async function agree() {
    setBusy(true); setError("");
    try {
      const { bags, missed } = await send(url, { body: { commit: true, replace, confirmation: look.confirmation } });
      keepMissed(missed);
      await refreshCart();
      router.push(bags.includes("food") ? "/cart" : "/cart?bag=shop");
    } catch (e) {
      setError(e.message);
      if (e.data?.preview) setLook(e.data.preview);
      setBusy(false);
    }
  }
  const count = look ? look.lines.reduce((s, l) => s + l.qty, 0) : 0;
  const total = look ? look.lines.reduce((s, l) => s + (l.now || 0) * l.qty, 0) : 0;
  return (
    <Panel small open onClose={onClose} title="Order again" note={look ? `From ${look.branch}, at today’s prices` : undefined}
      footer={<><Button tone="plain" onClick={onClose}>Cancel</Button><Button busy={busy} busyText="One moment…" disabled={!count} onClick={agree}>{replace ? "Replace my bag" : `Add ${count} to my bag`}</Button></>}>
      <Problem error={error} retry={look ? undefined : () => preview(replace)} className="mb-3" />
      {!look ? !error && <Loading /> : <>
        {(look.inBag > 0 || replace) && (
          <fieldset className="mb-2 text-[15px]">
            <legend className="sr-only">What is in your bag now</legend>
            {[[false, "Add to what is in my bag"], [true, "Empty my bag first"]].map(([choice, label]) => (
              <label key={label} className="flex min-h-11 items-center gap-3"><input type="radio" name="bag" checked={replace === choice} disabled={busy} onChange={() => preview(choice)} className="h-5 w-5 accent-[rgb(var(--brand))]" />{label}</label>
            ))}
          </fieldset>
        )}
        <ul className="divide-y divide-line/60">{look.lines.map((l, i) => <Line key={i} line={l} />)}</ul>
        {count > 0 ? <p className="mt-3 flex justify-between text-[15px] font-semibold tabular-nums"><span>Before taxes</span><span>{formatINR(total)}</span></p>
          : <p className="mt-3 text-[15px]">None of these can be ordered right now.</p>}
      </>}
    </Panel>
  );
}
