import Link from "next/link";
import AppShell from "@/components/AppShell";
import ProfileEditor from "@/components/diner/account/ProfileEditor";
import RewardsProgress from "@/components/diner/account/RewardsProgress";
import RowLink from "@/components/diner/account/RowLink";
import SignInFirst from "@/components/diner/account/SignInFirst";
import SignOut from "@/components/diner/account/SignOut";
import { getCurrentTenant } from "@/lib/tenant";
import { currentDiner } from "@/modules/access/guard";
import { isStaffRole } from "@/modules/access/rules";
import { readBinding, servingBranch } from "@/modules/branches/context";
import { caffeineText, caffeineToday } from "@/modules/customers/caffeine";
import { publicProfile, tierOf } from "@/modules/customers/profile";
import { orderHistory } from "@/modules/orders/history";
import { formatPaise } from "@/modules/shared/money";
import { clock, friendlyDay } from "@/modules/shared/time";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const cafe = await getCurrentTenant();
  const diner = cafe && (await currentDiner(cafe.id));
  const table = cafe && (await readBinding(cafe.id));
  const branch = cafe && (await servingBranch(cafe.id, table));
  const place = branch && (
    <RowLink href="/table" note={table ? `At ${branch.name}. Change or leave it here.` : "Scan its code to order to your seat"}>{table ? `Table ${table.table.label}` : `You order for pickup from ${branch.name}`}</RowLink>
  );
  if (!diner) {
    return (
      <SignInFirst title="Account" note="Sign in to see your orders and collect points." next="/account">
        {place}
        <RowLink href="/rewards">What points are worth</RowLink>
        <RowLink href="/feedback">Tell us how it was</RowLink>
      </SignInFirst>
    );
  }
  const own = { tenantId: cafe.id, userId: diner.id };
  const [{ orders }, caffeine] = await Promise.all([orderHistory({ ...own, take: 3 }), caffeineToday(own)]);
  const today = caffeineText(caffeine);
  return (
    <AppShell>
      <main className="space-y-9 px-5 pb-12">
        <ProfileEditor me={publicProfile(diner)} />
        <Link href="/rewards" className="sheet block p-6">
          <RewardsProgress points={diner.points} tier={tierOf(diner.points, cafe)} />
          <span className="mt-4 block text-[15px] font-semibold underline underline-offset-4">See rewards</span>
        </Link>
        <section>
          <h2 className="text-xl font-medium">Orders</h2>
          {orders.length ? (
            <div className="mt-1 divide-y divide-line/60">
              {orders.map((o) => (
                <Link key={o.id} href={`/order/${o.id}`} className="flex min-h-16 items-center justify-between gap-4 py-3 text-[15px]">
                  <span className="min-w-0">
                    <span className="block font-semibold">{friendlyDay(o.placedAt)}, {clock(o.placedAt)}</span>
                    <span className="block truncate text-[13px] text-muted">{o.items.map((i) => i.name).join(", ")}</span>
                  </span>
                  <span className="shrink-0 tabular-nums">{formatPaise(o.totalPaise)}</span>
                </Link>
              ))}
              <RowLink href="/account/orders">All orders</RowLink>
            </div>
          ) : <p className="mt-2 text-[15px] text-muted">Nothing yet. Your first order shows up here.</p>}
        </section>
        {today && (
          <section>
            <h2 className="text-xl font-medium">Caffeine today</h2>
            <p className="mt-2 text-[15px]"><span className="font-semibold">{today.amount}</span> <span className="text-muted">{today.note}</span></p>
          </section>
        )}
        <nav aria-label="More" className="divide-y divide-line/60 border-y border-line/60">
          {place}
          {cafe.shareEnabled && <RowLink href="/account/shares" note={`Post about your visit and get ${cafe.sharePoints} points`}>Shared posts</RowLink>}
          <RowLink href="/feedback">Tell us how it was</RowLink>
          {isStaffRole(diner.role) && <RowLink href="/admin">Team console</RowLink>}
        </nav>
        <SignOut />
      </main>
    </AppShell>
  );
}
