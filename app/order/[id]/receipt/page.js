import AppShell from "@/components/AppShell";
import { ReceiptFooter } from "@/components/diner/ThemeSlots";
import ReceiptActions from "@/components/diner/orders/ReceiptActions";
import { Help } from "@/components/diner/table/TableFrame";
import { PageTop } from "@/components/Header";
import { getCurrentTenant } from "@/lib/tenant";
import { currentDiner } from "@/modules/access/guard";
import { brandView } from "@/modules/branding/service";
import { receiptView } from "@/modules/orders/receipt";
import { formatPaise } from "@/modules/shared/money";
import { authorizeOrder } from "@/modules/tracking/access";

export const dynamic = "force-dynamic";

const Row = ({ label, children, strong }) => (
  <div className={`flex justify-between gap-6 ${strong ? "items-baseline text-ink" : "text-muted"}`}><dt className={strong ? "font-semibold" : ""}>{label}</dt><dd className="text-right tabular-nums">{children}</dd></div>
);

export default async function ReceiptPage({ params }) {
  const { id } = await params;
  const cafe = await getCurrentTenant();
  const diner = cafe && (await currentDiner(cafe.id));
  const order = cafe && (await authorizeOrder({ tenantId: cafe.id, orderId: id, userId: diner?.id, purpose: "receipt" }));
  if (!order) return <Help title="Receipt unavailable" message="Open it on the phone you ordered from, or find the order with your mobile number." />;

  const r = receiptView(order, cafe);
  const { name, address, gstin, fssai } = r.outlet;
  return (
    <AppShell nav={false} action={<ReceiptActions href={`/api/orders/${order.id}/receipt/download`} name={`${r.title} ${r.orderNo}`} />}>
      <main className="px-5 pb-12 text-[15px] [overflow-wrap:anywhere]">
        <PageTop title={r.title} note={`Order ${r.orderNo}, ${r.service}`} home={`/order/${order.id}`} />
        {r.notice && <p className="mt-5 rounded-3xl bg-accent-tint px-5 py-4 font-semibold">{r.notice}</p>}
        <article className="sheet mt-6 p-6 print:!shadow-none">
          <h2 className="text-xl font-medium">{r.cafe}</h2>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">{[name, address, gstin && `GSTIN ${gstin}`, fssai && `FSSAI ${fssai}`].filter(Boolean).map((line) => <span key={line} className="block">{line}</span>)}</p>
          <ul className="mt-5 space-y-3 border-t border-line/60 pt-5">
            {r.lines.map((l, i) => (
              <li key={i} className="flex justify-between gap-6"><span>{l.qty} × {l.name}{l.detail && <span className="block text-[13px] text-muted">{l.detail}</span>}</span><span className="tabular-nums">{formatPaise(l.paise)}</span></li>
            ))}
          </ul>
          <dl className="mt-5 space-y-2 border-t border-line/60 pt-5">
            {r.rows.map((row) => <Row key={row.label} label={row.label}>{formatPaise(row.paise)}</Row>)}
            <Row label="Total" strong><span className="font-serif text-[28px] font-medium">{formatPaise(r.totalPaise)}</span></Row>
          </dl>
          <dl className="mt-5 space-y-2 border-t border-line/60 pt-5">
            <Row label="Payment">{r.payment}</Row>
            {r.invoiceNo && <Row label="Bill number">{r.invoiceNo}</Row>}
            <Row label="Ordered">{r.placedAt}</Row>
            {r.paidAt && <Row label="Paid">{r.paidAt}</Row>}
          </dl>
          <ReceiptFooter brand={brandView(cafe)} note={order.branch?.receiptFooter} />
        </article>
      </main>
    </AppShell>
  );
}
