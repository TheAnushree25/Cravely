import AppShell from "@/components/AppShell";
import FeedbackForm from "@/components/diner/orders/FeedbackForm";
import { Help } from "@/components/diner/table/TableFrame";
import { getCurrentTenant } from "@/lib/tenant";
import { currentDiner } from "@/modules/access/guard";
import { feedbackFor } from "@/modules/orders/feedback";
import { authorizeOrder } from "@/modules/tracking/access";

export const dynamic = "force-dynamic";

// ?orderId= is about one order and has one answer. Without it, it is about the visit.
export default async function FeedbackPage({ searchParams }) {
  const { orderId } = await searchParams;
  const cafe = await getCurrentTenant();
  const diner = cafe && (await currentDiner(cafe.id));
  const order = cafe && orderId && (await authorizeOrder({ tenantId: cafe.id, orderId: String(orderId), userId: diner?.id, purpose: "feedback" }));
  if (!cafe || (orderId && !order)) return <Help title="Order unavailable" message="Open this page on the phone you ordered from, or find the order with your mobile number." />;
  return (
    <AppShell nav={false}>
      <FeedbackForm orderId={order?.id} orderNo={order && (order.orderNo || order.id.slice(-6).toUpperCase())}
        before={order ? await feedbackFor({ tenantId: cafe.id, orderId: order.id }) : null} share={diner && cafe.shareEnabled ? cafe.sharePoints : 0} />
    </AppShell>
  );
}
