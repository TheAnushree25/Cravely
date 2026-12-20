import { prisma } from "@/lib/db";
import { branchWhere } from "@/modules/access/guard";
import { printPrefs } from "@/modules/branches/print";
import { receiptView } from "@/modules/orders/receipt";
import { formatPaise } from "@/modules/shared/money";
import AutoPrint from "../../AutoPrint";
import { forStaff, Paper } from "../../paper";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bill", robots: { index: false } };

// The bill for the guest. Printing it again gives exactly the same paper.
export default async function Bill({ params }) {
  const { id } = await params;
  return forStaff("orders.view", async (gate) => {
    const [order, cafe] = await Promise.all([
      prisma.order.findFirst({ where: { id, tenantId: gate.tenantId, ...branchWhere(gate) }, include: { items: true, branch: true } }),
      prisma.tenant.findUnique({ where: { id: gate.tenantId } }),
    ]);
    if (!order) return null;
    const b = receiptView(order, cafe);
    const paid = order.paymentStatus === "paid", off = order.status === "cancelled" || !!order.voidedAt;
    return (
      <Paper width={printPrefs(order.branch).paper}>
        <AutoPrint />
        <div className="mid">
          <h1>{b.cafe}</h1>
          {b.outlet.name && <p>{b.outlet.name}</p>}
          {b.outlet.address && <p className="small">{b.outlet.address}</p>}
          {b.outlet.gstin && <p className="small">GSTIN {b.outlet.gstin}</p>}
          {b.outlet.fssai && <p className="small">FSSAI {b.outlet.fssai}</p>}
        </div>
        {off ? <p className="mark">{order.voidedAt ? "VOID" : "CANCELLED"}</p> : !paid && <p className="mark">NOT PAID YET</p>}
        <div className="gap">
          {b.invoiceNo && <p className="row"><b>{paid && b.outlet.gstin ? "Tax invoice" : "Bill"}</b><b>{b.invoiceNo}</b></p>}
          <p className="row"><span>Order {b.orderNo}</span><span>{b.service}</span></p>
          <p className="small">{b.paidAt || b.placedAt}</p>
        </div>
        <div className="gap">{b.lines.map((l, i) => <div key={i}><p className="row"><span>{l.qty} × {l.name}</span><span>{formatPaise(l.paise)}</span></p>{l.detail && <p className="small">{l.detail}</p>}</div>)}</div>
        <div className="gap">{b.rows.map((r) => <p key={r.label} className="row"><span>{r.label}</span><span>{formatPaise(r.paise)}</span></p>)}</div>
        <div className="gap"><p className="row big"><span>Total</span><span>{formatPaise(b.totalPaise)}</span></p><p className="row"><span>Payment</span><span>{b.payment}</span></p></div>
        <div className="gap mid small">{b.footer.map((line) => <p key={line}>{line}</p>)}<p>Made with Cravely</p></div>
      </Paper>
    );
  });
}
