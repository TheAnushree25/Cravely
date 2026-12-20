import AppShell from "@/components/AppShell";
import { Pill } from "@/components/console/kit";
import ShareForm from "@/components/diner/account/ShareForm";
import SignInFirst from "@/components/diner/account/SignInFirst";
import { PageTop } from "@/components/Header";
import { getCurrentTenant } from "@/lib/tenant";
import { currentDiner } from "@/modules/access/guard";
import { sharesOf } from "@/modules/customers/shares";
import { friendlyDay } from "@/modules/shared/time";

export const dynamic = "force-dynamic";

const STATE = { pending: ["calm", "Being checked"], approved: ["good", "Approved"], rejected: ["bad", "Not accepted"] };

export default async function SharesPage({ searchParams }) {
  const { orderId } = await searchParams;
  const cafe = await getCurrentTenant();
  const diner = cafe && (await currentDiner(cafe.id));
  const offer = cafe?.shareEnabled ? `Post about your visit, send us the link and get ${cafe.sharePoints} points. One post a day.` : "The café isn’t giving points for posts right now.";
  if (!diner) return <SignInFirst title="Shared posts" note={offer} next="/account/shares" home="/account" />;

  const posts = await sharesOf({ tenantId: cafe.id, userId: diner.id });
  return (
    <AppShell>
      <main className="px-5 pb-12">
        <PageTop title="Shared posts" note={offer} home="/account" />
        {cafe.shareEnabled && <ShareForm orderId={typeof orderId === "string" ? orderId : undefined} />}
        {posts.length > 0 && (
          <section className="mt-10">
            <h2 className="text-xl font-medium">Sent</h2>
            <ul className="mt-1 divide-y divide-line/60">
              {posts.map((p) => {
                const [tone, label] = STATE[p.status] || STATE.pending;
                return (
                  <li key={p.id} className="flex items-start justify-between gap-4 py-4 text-[15px]">
                    <span className="min-w-0">
                      <span className="block font-semibold [overflow-wrap:anywhere]">{p.site}</span>
                      <span className="block text-[13px] text-muted">{friendlyDay(p.sentAt)}{p.status === "approved" && p.points > 0 && `, ${p.points} points added`}</span>
                      {p.reason && <span className="mt-1 block text-[13px]">{p.reason}</span>}
                    </span>
                    <Pill tone={tone}>{label}</Pill>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </main>
    </AppShell>
  );
}
