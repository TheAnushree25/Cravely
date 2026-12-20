"use client";

import { Suspense } from "react";
import { queryString, useApi } from "@/components/console/api";
import { Heat, Lines, Shares } from "@/components/console/Chart";
import { buttonClass, Card, Empty, Figure, Loaded, Loading, PageHead } from "@/components/console/kit";
import { averageText, change, changeText, dayLabel, pointsText } from "@/modules/reporting/periods";
import { formatPaise } from "@/modules/shared/money";
import { BestSellers, inRupees, money, Outlet, Period, useAddress } from "./parts";

const Download = ({ what, fields, sheet }) => (
  <a href={`/api/admin/analytics/export${queryString({ ...fields, sheet })}`} download aria-label={`Download ${what} as a spreadsheet`} className={`${buttonClass("quiet", true)} -mr-3`}>Download</a>
);

function Report({ data, fields }) {
  const { period, sales, before, returned, returnedBefore, over, best, least, channels, methods, busy } = data;
  const than = period.days === 1 ? "the day before" : `the ${period.days} days before`;
  const days = period.days === 1 ? dayLabel(period.first) : `${dayLabel(period.first)} to ${dayLabel(period.last)}`;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 [&>:first-child]:col-span-2 [&>:last-child]:col-span-2 lg:[&>*]:!col-span-1">
        <Figure label="Sales" value={formatPaise(sales.salesPaise)} note={changeText(change(sales.salesPaise, before.salesPaise), than)} />
        <Figure label="Orders" value={sales.orders.toLocaleString("en-IN")} note={changeText(change(sales.orders, before.orders), than)} />
        <Figure label="Average order" value={averageText(sales.averagePaise)} note={changeText(change(sales.averagePaise, before.averagePaise), than)} />
        <Figure label="Guests who came back" value={returned.percent === null ? "–" : `${returned.percent}%`} note={returned.guests ? pointsText(returned.percent, returnedBefore.percent, than) : "No guests with a number yet"} />
      </div>
      {sales.orders === 0
        ? <Card><Empty title="No sales in this period">Choose other days, or another outlet.</Empty></Card>
        : (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title={`Sales by ${period.unit}`} note={days} action={<Download what="sales by day" fields={fields} sheet="sales" />} className="lg:col-span-2">
              <Lines label={`Sales by ${period.unit}`} labels={over.labels} format={money} height={300}
                series={[{ name: "These days", values: over.now.map(inRupees) }, ...(over.before ? [{ name: `${than[0].toUpperCase()}${than.slice(1)}`, values: over.before.map(inRupees) }] : [])]} />
            </Card>
            <Card title="Best sellers" action={<Download what="items sold" fields={fields} sheet="items" />}><BestSellers items={best} /></Card>
            {least.length > 0 && <Card title="Least sold"><BestSellers items={least} /></Card>}
            <Card title="Where orders come from"><Shares label="Where orders come from" unit="Orders" items={channels.map((c) => ({ label: c.label, value: c.orders }))} /></Card>
            <Card title="How guests pay"><Shares label="How guests pay" unit="Sales" format={money} items={methods.map((m) => ({ label: m.label, value: inRupees(m.salesPaise) }))} /></Card>
            {busy && <Card title="Busy hours" note="Orders by weekday and hour" className="lg:col-span-2"><Heat label="Busy hours" {...busy} /></Card>}
          </div>
        )}
    </div>
  );
}

function Analytics() {
  const [fields, set] = useAddress();
  const data = useApi(`/api/admin/analytics${queryString(fields)}`);
  return (
    <>
      <PageHead title="Analytics" />
      <Period fields={fields} set={set}><Outlet value={fields.branchId} onChange={(branchId) => set({ branchId })} /></Period>
      <Loaded of={data}>{(d) => <Report data={d} fields={fields} />}</Loaded>
    </>
  );
}

export default function AnalyticsPage() {
  return <Suspense fallback={<Loading />}><Analytics /></Suspense>;
}
