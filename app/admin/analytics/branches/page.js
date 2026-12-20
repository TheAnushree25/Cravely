"use client";

import { Suspense, useState } from "react";
import { queryString, useApi } from "@/components/console/api";
import { Columns, Lines } from "@/components/console/Chart";
import { Card, Empty, LinkButton, Loaded, Loading, PageHead, Panel, Select, Table } from "@/components/console/kit";
import { averageText, changeText } from "@/modules/reporting/periods";
import { formatPaise } from "@/modules/shared/money";
import { BestSellers, inRupees, money, ordersText, Period, useAddress } from "../parts";

const RANKS = {
  sales: ["Sales", (r) => r.salesPaise], orders: ["Orders", (r) => r.orders], average: ["Average order", (r) => r.averagePaise],
  people: ["Guests seated", (r) => r.people], returned: ["Guests who came back", (r) => r.returned], change: ["Change", (r) => r.change],
};
// Most first. What isn't known goes last instead of counting as nothing.
const ranked = (rows, by) => [...rows].sort((x, y) => { const a = by(x), b = by(y); return a === null ? (b === null ? 0 : 1) : b === null ? -1 : b - a; });
const Second = ({ children }) => <span className="block text-[13px] font-normal text-muted">{children}</span>;

function Comparison({ data, rank }) {
  const [openId, setOpenId] = useState(undefined);
  const { period, labels, total, rows } = data;
  if (data.outlets < 2) return <Card><Empty title="Only one outlet so far" action={<LinkButton href="/admin/branches">Add an outlet</LinkButton>}>Once there are two, you can compare them here.</Empty></Card>;
  if (!total.orders && rows.every((r) => r.change === null)) return <Card><Empty title="No sales in this period">Choose other days to compare your outlets.</Empty></Card>;

  const than = period.days === 1 ? "the day before" : `the ${period.days} days before`;
  const selling = ranked(rows, RANKS.sales[1]).filter((r) => r.orders), top = selling.slice(0, 5);
  const open = rows.find((r) => r.id === openId);
  return (
    <div className="space-y-6">
      <Card title={`${formatPaise(total.salesPaise)} from ${ordersText(total.orders)}`} note={changeText(total.change, than)}>
        {top.length > 0 && <Lines label={`Sales by ${period.unit} and outlet`} note={selling.length > 5 ? "The five outlets that sold most" : ""} labels={labels} format={money} series={top.map((r) => ({ name: r.name, values: r.over.map(inRupees) }))} />}
      </Card>
      <Card flush>
        <Table label="Outlets compared" rows={ranked(rows, RANKS[rank][1])} rowKey={(r) => r.id || "none"} onOpen={(r) => setOpenId(r.id)} columns={[
          { key: "name", label: "Outlet", cell: (r) => <>{r.name}<Second>{r.id ? `${r.share ?? 0}% of sales` : "Orders that aren't tied to an outlet"}</Second></> },
          { key: "orders", label: "Orders", cell: (r) => <><span className="hidden sm:inline">{r.orders.toLocaleString("en-IN")}</span><span className="sm:hidden">{ordersText(r.orders)}</span><Second>{averageText(r.averagePaise)} average</Second></> },
          { key: "people", label: "Guests seated", phone: false, cell: (r) => r.people?.toLocaleString("en-IN") ?? <span className="text-muted">Not recorded</span> },
          { key: "returned", label: "Came back", phone: false, cell: (r) => (r.returned === null ? <span className="text-muted">Not known</span> : `${r.returned}%`) },
          { key: "sales", label: "Sales", end: true, cell: (r) => <><span className="font-bold">{formatPaise(r.salesPaise)}</span><Second>{changeText(r.change, than)}</Second></> },
        ]} />
      </Card>
      <Panel open={!!open} onClose={() => setOpenId(undefined)} title={open?.name || ""} note={open && `${formatPaise(open.salesPaise)} from ${ordersText(open.orders)}`}>
        {open && (open.orders ? (
          <div className="space-y-8">
            <section><h3 className="mb-2 font-sans text-[15px] font-bold">Sales by {period.unit}</h3><Columns label={`Sales by ${period.unit}`} unit="Sales" format={money} data={labels.map((label, i) => ({ label, value: inRupees(open.over[i]) }))} /></section>
            <section><h3 className="mb-4 font-sans text-[15px] font-bold">Best sellers</h3><BestSellers items={open.best} /></section>
            <dl className="grid grid-cols-2 gap-4 border-t border-line/60 pt-5 text-sm">
              <div><dt className="text-muted">Guests seated</dt><dd className="mt-1 font-semibold">{open.people?.toLocaleString("en-IN") ?? "Not recorded"}</dd></div>
              <div><dt className="text-muted">Guests who came back</dt><dd className="mt-1 font-semibold">{open.returned === null ? "Not known" : `${open.returned}%`}</dd></div>
            </dl>
          </div>
        ) : <Empty title="No sales in this period">It sold something in the days before.</Empty>)}
      </Panel>
    </div>
  );
}

function Compare() {
  const [{ by, ...fields }, set] = useAddress();
  const rank = Object.hasOwn(RANKS, by || "") ? by : "sales";
  const data = useApi(`/api/admin/analytics/branches${queryString(fields)}`);
  return (
    <>
      <PageHead title="Compare outlets" />
      <Period fields={fields} set={set}>
        <Select aria-label="Sort by" value={rank} onChange={(e) => set({ by: e.target.value })} className="sm:!w-56">
          {Object.entries(RANKS).map(([id, [label]]) => <option key={id} value={id}>Sort by {label.toLowerCase()}</option>)}
        </Select>
      </Period>
      <Loaded of={data}>{(d) => <Comparison data={d} rank={rank} />}</Loaded>
    </>
  );
}

export default function ComparePage() {
  return <Suspense fallback={<Loading />}><Compare /></Suspense>;
}
