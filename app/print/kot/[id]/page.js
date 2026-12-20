import { prisma } from "@/lib/db";
import { branchWhere } from "@/modules/access/guard";
import { printPrefs } from "@/modules/branches/print";
import { stamp } from "@/modules/shared/time";
import AutoPrint from "../../AutoPrint";
import { forStaff, Paper } from "../../paper";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kitchen ticket", robots: { index: false } };

// The ticket for the kitchen: big words, no prices.
export default async function Ticket({ params }) {
  const { id } = await params;
  return forStaff("orders.view", async (gate) => {
    const order = await prisma.order.findFirst({ where: { id, tenantId: gate.tenantId, ...branchWhere(gate) }, include: { items: true, branch: true } });
    if (!order) return null;
    return (
      <Paper width={printPrefs(order.branch).paper}>
        <AutoPrint />
        <div className="mid"><h1>{order.tableLabel ? `Table ${order.tableLabel}` : order.source === "pos" ? "Counter" : "Pickup"}</h1><p className="big">{order.orderNo || order.invoiceNo || order.id.slice(-6).toUpperCase()}</p><p className="small">{stamp(order.createdAt)}</p></div>
        {order.status === "cancelled" ? <p className="mark">CANCELLED</p> : order.paymentStatus !== "paid" && <p className="mark">NOT PAID YET: DON&apos;T START</p>}
        <div className="gap">
          {order.items.map((i) => (
            <div key={i.id} style={{ padding: "1mm 0" }}>
              <p className="big">{i.qty} × {i.name}</p>
              {[i.size !== "Regular" && i.size, i.milk].filter(Boolean).length > 0 && <p>{[i.size !== "Regular" && i.size, i.milk].filter(Boolean).join(", ")}</p>}
              {i.note && <p><b>Note: {i.note}</b></p>}
            </div>
          ))}
        </div>
        {order.kitchenNote && <div className="gap"><p className="big">{order.kitchenNote}</p></div>}
      </Paper>
    );
  });
}
