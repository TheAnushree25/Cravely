"use client";

import Link from "next/link";
import { Suspense } from "react";
import { queryString, useApi } from "@/components/console/api";
import { Columns } from "@/components/console/Chart";
import { Button, Card, Empty, LinkButton, Loaded, Loading, PageHead } from "@/components/console/kit";
import { useCan, useMe } from "@/components/console/Shell";
import { averageText, dayText, weekday } from "@/modules/reporting/periods";
import { formatPaise } from "@/modules/shared/money";
import { istInstant, istParts, longDay, todayIst } from "@/modules/shared/time";
import { BestSellers, Day, inRupees, money, ordersText, Outlet, useAddress } from "./analytics/parts";

const greeting = () => { const { minutes } = istParts(); return minutes < 720 ? "Good morning" : minutes < 1020 ? "Good afternoon" : "Good evening"; };
const one = (n, single, many) => (n === 1 ? single : many);

// What waits for a person, most urgent first, each line the way to where it gets done.
function waiting({ unpaid, refunds, feedback, soldOut }) {
  const more = soldOut.count - soldOut.names.length;
  return [
    [unpaid, one(unpaid, "counter order", "counter orders"), "Not paid for over 30 minutes", "/admin/orders", { view: "pay" }],
    [refunds, one(refunds, "refund", "refunds"), "The guest is still waiting for the money", "/admin/orders", { view: "refunds" }],
    [soldOut.count, one(soldOut.count, "item sold out", "items sold out"), `${soldOut.names.join(", ")}${more > 0 ? ` and ${more} more` : ""}`, "/admin/menu/availability"],
    [feedback, one(feedback, "comment", "comments"), "Nobody has replied yet", "/admin/feedback", { view: "unanswered" }],
  ].filter(([n]) => n > 0).slice(0, 3);
}

function NeedsYou({ todo, branchId }) {
  const lines = waiting(todo);
  return (
    <section className="border-t border-line/60 p-6 sm:p-8 lg:border-l lg:border-t-0">
      <h2 className="font-sans text-[15px] font-bold">Needs you now</h2>
      {lines.length === 0 && <p className="mt-3 text-sm text-muted">Nothing is waiting for you.</p>}
      <ul className="mt-2 divide-y divide-line/60">
        {lines.map(([n, what, why, path, filter]) => (
          <li key={what}>
            <Link href={`${path}${queryString({ ...filter, branchId })}`} className="group flex min-h-14 items-center gap-3 py-3 text-sm">
              <span className="min-w-0 flex-1"><span className="block font-semibold underline-offset-4 group-hover:underline">{n} {what}</span><span className="block truncate text-[13px] text-muted">{why}</span></span>
              <span aria-hidden className="text-xl leading-none text-muted transition-colors duration-150 group-hover:text-brand">›</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const Quiet = ({ label, children, note }) => (
  <div className="pr-8 sm:px-8 sm:first:pl-0">
    <dt className="text-[13px] text-muted">{label}</dt>
    <dd className="mt-1 text-lg font-semibold tabular-nums sm:text-xl">{children}</dd>
    {note && <dd className="text-[13px] text-muted">{note}</dd>}
  </div>
);

function DayAtAGlance({ day, branchId }) {
  const { sales, before, live, hours, best, today } = day, on = weekday(day.day);
  const than = today ? `last ${on} by this time` : `the ${on} before`;
  return (
    <div className="space-y-6">
      <div className={`sheet grid overflow-hidden ${live ? "lg:grid-cols-[minmax(0,1fr)_360px]" : ""}`}>
        <section className="metric-cover p-6 sm:p-8">
          <h2 className="font-sans text-[15px] font-bold">{today ? "Sales today" : "Sales"}</h2>
          <p className="mt-4 font-serif text-[clamp(42px,12vw,76px)] font-medium leading-none tracking-tight tabular-nums">{formatPaise(sales.salesPaise)}</p>
          <p className="mt-4 text-[15px] text-muted">{dayText(sales, before, than)}</p>
          <dl className="mt-8 flex flex-wrap gap-y-4 sm:divide-x sm:divide-line/60">
            <Quiet label="Orders">{sales.orders.toLocaleString("en-IN")}</Quiet>
            <Quiet label="Average order">{averageText(sales.averagePaise)}</Quiet>
            {live && <Quiet label="Open orders" note={live.tables && `${live.tables.busy} of ${live.tables.all} tables in use`}><Link href={`/admin/orders${queryString({ branchId })}`} className="underline-offset-4 hover:underline">{live.orders}</Link></Quiet>}
          </dl>
        </section>
        {live && <NeedsYou todo={live.todo} branchId={branchId} />}
      </div>
      {sales.orders === 0
        ? <Card><Empty title={today ? "No sales yet today" : "No sales on this day"}>{today ? "The first paid order shows up here by itself." : "Choose another day to look at."}</Empty></Card>
        : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <Card title="Sales by hour">
              <Columns label="Sales by hour" unit="Sales" format={money} height={300}
                data={hours.map((h) => ({ label: h.label, value: inRupees(h.salesPaise), note: h.orders ? ordersText(h.orders) : "" }))} />
            </Card>
            <Card title="Best sellers"><BestSellers items={best} /></Card>
          </div>
        )}
    </div>
  );
}

function Overview() {
  const orders = useCan("orders.view"), tables = useCan("floor.layout"), menu = useCan("menu.write");
  const me = useMe(), mayAdd = useCan("branch.create");
  const [fields, set] = useAddress();
  const today = todayIst(), day = fields.day && fields.day < today ? fields.day : today;
  const data = useApi(me.branches.length ? `/api/admin/stats${queryString({ branchId: fields.branchId, day: fields.day })}` : null, { every: day === today ? 30_000 : 0 });
  const first = me.name?.includes("@") ? "" : me.name?.trim().split(/\s+/)[0]; // without a name it is the sign-in address
  const hello = `${greeting()}, ${first || me.cafe.name}`;

  if (!me.branches.length) {
    return (
      <>
        <PageHead title={hello} />
        <Card>{mayAdd
          ? <Empty title="Add your first outlet" action={<LinkButton href="/admin/branches">Add an outlet</LinkButton>}>Orders, tables and sales all belong to an outlet.</Empty>
          : <Empty title="You aren't at an outlet yet">Ask the owner to add you to one. Its numbers show up here right after.</Empty>}</Card>
      </>
    );
  }
  return (
    <>
      <PageHead title={day === today ? hello : longDay(istInstant(day, 720))} note={day === today ? longDay(new Date()) : "How the day went"}>
        {day !== today && <Button tone="quiet" onClick={() => set({ day: "" })}>Back to today</Button>}
        <Outlet value={fields.branchId} onChange={(branchId) => set({ branchId })} />
        <Day label="Day" value={day} max={today} onChange={(d) => set({ day: d < today ? d : "" })} />
      </PageHead>
      <nav aria-label="Quick actions" className="mb-6 flex flex-wrap gap-2">
        {orders && <LinkButton href={`/admin/orders${queryString({ branchId: fields.branchId })}`}>Live orders</LinkButton>}
        {tables && <LinkButton tone="plain" href={`/admin/tables${queryString({ branchId: fields.branchId })}`}>Tables &amp; QR</LinkButton>}
        {menu && <LinkButton tone="plain" href="/admin/menu">Edit menu</LinkButton>}
      </nav>
      <Loaded of={data}>{(d) => <DayAtAGlance day={d} branchId={fields.branchId} />}</Loaded>
    </>
  );
}

export default function OverviewPage() {
  return <Suspense fallback={<Loading />}><Overview /></Suspense>;
}
