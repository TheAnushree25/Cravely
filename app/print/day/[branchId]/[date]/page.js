import { prisma } from "@/lib/db";
import { printPrefs } from "@/modules/branches/print";
import { requireTill } from "@/modules/pos/access";
import { dayState } from "@/modules/pos/dayEnd";
import { formatPaise } from "@/modules/shared/money";
import { clock, longDay, stamp } from "@/modules/shared/time";
import AutoPrint from "../../../AutoPrint";
import { forStaff, Paper } from "../../../paper";

export const dynamic = "force-dynamic";
export const metadata = { title: "Day report", robots: { index: false } };

const WAY = { cash: "Cash", upi: "UPI", card: "Card", other: "Other", online: "Online" };
const Row = ({ label, children, strong }) => <p className="row">{strong ? <><b>{label}</b><b>{children}</b></> : <><span>{label}</span><span>{children}</span></>}</p>;

// The report of one day, on the same paper as the bills.
export default async function DayReport({ params }) {
  const { branchId, date } = await params;
  return forStaff("till.dayend", async () => {
    const { gate, branch, tenant } = await requireTill("till.dayend", branchId);
    const state = await dayState({ gate, branch, date });
    const s = state.summary, cafe = tenant || (await prisma.tenant.findUnique({ where: { id: gate.tenantId } }));
    return (
      <Paper width={printPrefs(branch).paper}>
        <AutoPrint />
        <div className="mid"><h1>{cafe.storeName || cafe.name}</h1><p>{branch.name}</p><p><b>{longDay(`${date}T12:00:00+05:30`)}</b></p></div>
        {!state.closed && <p className="mark">NOT CLOSED YET</p>}
        <div className="gap"><Row label={`Sales, ${s.sales.count}`}>{formatPaise(s.sales.paise)}</Row><Row label="Given back">{formatPaise(-s.backPaise)}</Row><Row strong label="Kept">{formatPaise(s.netPaise)}</Row></div>
        <div className="gap"><p><b>How guests paid</b></p>{Object.entries(s.tenders).map(([k, m]) => <Row key={k} label={`${WAY[k] || k}, ${m.count}`}>{formatPaise(m.paise)}</Row>)}<Row label={`Online, ${s.channels.online.count}`}>{formatPaise(s.channels.online.paise)}</Row></div>
        <div className="gap"><p><b>Where they ordered</b></p><Row label={`At the till, ${s.channels.till.count}`}>{formatPaise(s.channels.till.paise)}</Row><Row label={`Phone, paid at counter, ${s.channels.counter.count}`}>{formatPaise(s.channels.counter.paise)}</Row><Row label={`Phone, paid online, ${s.channels.online.count}`}>{formatPaise(s.channels.online.paise)}</Row><Row label={`Not paid, ${s.unpaid.count}`}>{formatPaise(s.unpaid.paise)}</Row></div>
        <div className="gap"><Row label="CGST">{formatPaise(s.cgstPaise)}</Row><Row label="SGST">{formatPaise(s.sgstPaise)}</Row><Row label="Discounts">{formatPaise(s.discountPaise)}</Row>{s.rewardPaise > 0 && <Row label="Points and rewards">{formatPaise(s.rewardPaise)}</Row>}{s.invoices && <><Row label="First bill">{s.invoices.first}</Row><Row label="Last bill">{s.invoices.last}</Row></>}</div>
        {s.shifts.length > 0 && <div className="gap"><p><b>Cash drawer</b></p>{s.shifts.map((x) => <div key={x.id}><Row label={`${clock(x.openedAt)} to ${x.closedAt ? clock(x.closedAt) : "now"}`}>{x.closedAt ? `${formatPaise(x.countedPaise)} counted` : "open"}</Row>{!!x.variancePaise && <p className="small">{formatPaise(Math.abs(x.variancePaise))} {x.variancePaise < 0 ? "short" : "over"}{x.note ? `: ${x.note}` : ""}</p>}</div>)}</div>}
        {[...s.voids, ...s.refunds].length > 0 && <div className="gap"><p><b>Given back</b></p>{[...s.voids, ...s.refunds].map((v, i) => <div key={i}><Row label={v.no}>{formatPaise(v.paise)}</Row><p className="small">{v.reason}, {v.by}{v.approvedBy ? `, approved by ${v.approvedBy}` : ""}</p></div>)}</div>}
        <div className="gap mid small"><p>{state.closed ? `Closed by ${state.closed.by}, ${stamp(state.closed.at)}` : `Printed ${stamp(new Date())}`}</p><p>Made with Cravely</p></div>
      </Paper>
    );
  });
}
