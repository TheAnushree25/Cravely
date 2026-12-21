"use client";

import Link from "next/link";
import { useApi } from "@/components/console/api";
import { Lines } from "@/components/console/Chart";
import { Card, Figure, Loaded, More, PageHead } from "@/components/console/kit";
import { monthLabel } from "@/modules/platform/analytics/mrr";
import { formatPaise } from "@/modules/shared/money";

const rupees = (r) => formatPaise(Math.round(r * 100));

const Todo = ({ items }) => (
  <ul className="divide-y divide-line/60">
    {items.map((t) => (
      <li key={t.title}>
        <Link href={t.href} className="flex items-center justify-between gap-4 px-5 py-4 transition-colors duration-150 hover:bg-canvas/70">
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className="block text-[15px] font-semibold">{t.title}</span>
            {t.note && <span className="mt-0.5 block text-[13px] text-muted">{t.note}</span>}
          </span>
          <span aria-hidden className="shrink-0 text-xl leading-none text-brand">›</span>
        </Link>
      </li>
    ))}
  </ul>
);

function Attention({ todo }) {
  const more = todo.slice(3);
  return (
    <Card title="Needs attention" flush={todo.length > 0}>
      {todo.length ? <div className="pt-2"><Todo items={todo.slice(0, 3)} /></div> : <p className="text-[15px] text-muted">Nothing needs you right now.</p>}
      {more.length > 0 && <div className="border-t border-line/60 px-5 pt-1"><More label={`${more.length} more`}><div className="-mx-5"><Todo items={more} /></div></More></div>}
    </Card>
  );
}

function Income({ of }) {
  return (
    <section className="metric-cover p-6 sm:p-8" aria-label="Monthly income">
      <p className="text-sm font-semibold text-muted">Monthly income</p>
      <p className="serif mt-2 text-[52px] font-medium leading-none tracking-tight tabular-nums sm:text-[68px]">{formatPaise(of.paise)}</p>
      <p className="mt-4 text-[15px] text-muted">{of.says}</p>
    </section>
  );
}

export default function DashboardPage() {
  const page = useApi("/api/super/stats", { every: 60_000 });
  return (
    <div>
      <PageHead title="Dashboard" note="Café activity, subscriptions and accounts that need attention." />
      <Loaded of={page}>{({ income, figures, todo }) => (
        <div className="space-y-6">
          {income && <Income of={income} />}
          <div className={`grid gap-4 sm:grid-cols-3 ${income ? "pt-2" : ""}`}>
            {figures.map(({ href, ...f }) => (
              <Link key={href} href={href} className="block rounded-[1.25rem] transition-shadow duration-150 hover:shadow-[0_0_0_1.5px_rgb(var(--brand)/.35)]"><Figure {...f} /></Link>
            ))}
          </div>
          <div className={income ? "grid items-start gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]" : ""}>
            {income && (
              <Card title="The last 12 months" action={<Link href="/super/analytics?months=12" className="text-[13px] font-semibold text-brand-dark hover:underline">More numbers</Link>}>
                <Lines label="Monthly income, the last 12 months" labels={income.line.map((m) => monthLabel(m.month))} format={rupees}
                  series={[{ name: "Monthly income", values: income.line.map((m) => (m.paise === null ? null : m.paise / 100)) }]} />
              </Card>
            )}
            <Attention todo={todo} />
          </div>
        </div>
      )}</Loaded>
    </div>
  );
}
