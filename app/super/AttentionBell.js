"use client";

import Link from "next/link";
import { useState } from "react";
import { useApi } from "@/components/console/api";
import { BellButton, Empty, Loaded, Panel } from "@/components/console/kit";

// What needs the platform team, behind the bell at the top of every page: the same list as
// "Needs attention" on the dashboard.
export default function AttentionBell() {
  const page = useApi("/api/super/stats", { every: 5 * 60_000 });
  const [open, setOpen] = useState(false);
  const todo = page.data?.todo || [];
  return (
    <>
      <BellButton count={todo.length} label="Needs attention" onClick={() => setOpen(true)} />
      <Panel open={open} onClose={() => setOpen(false)} title="Needs attention" note={todo.length ? `${todo.length} to look at` : undefined}>
        <Loaded of={page}>{() => (todo.length ? (
            <ul className="-mx-2 space-y-1">
              {todo.map((t) => (
                <li key={t.title}>
                  <Link href={t.href} onClick={() => setOpen(false)} className="flex items-center justify-between gap-4 rounded-2xl px-3 py-3 transition-colors duration-150 hover:bg-canvas">
                    <span className="min-w-0 [overflow-wrap:anywhere]"><span className="block text-[15px] font-semibold">{t.title}</span>{t.note && <span className="mt-0.5 block text-[13px] text-muted">{t.note}</span>}</span>
                    <span aria-hidden className="shrink-0 text-xl leading-none text-brand">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <Empty title="Nothing needs you">The platform is running smoothly.</Empty>)}</Loaded>
      </Panel>
    </>
  );
}
