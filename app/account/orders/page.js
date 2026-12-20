import AppShell from "@/components/AppShell";
import OrdersView from "@/components/diner/account/OrdersView";
import SignInFirst from "@/components/diner/account/SignInFirst";
import { PageTop } from "@/components/Header";
import { getCurrentTenant } from "@/lib/tenant";
import { currentDiner } from "@/modules/access/guard";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const cafe = await getCurrentTenant();
  if (!cafe || !(await currentDiner(cafe.id))) return <SignInFirst title="Your orders" note="Sign in to see them all." next="/account/orders" home="/account" />;
  return (
    <AppShell>
      <main className="px-5 pb-12">
        <PageTop title="Your orders" home="/account" />
        <OrdersView />
      </main>
    </AppShell>
  );
}
