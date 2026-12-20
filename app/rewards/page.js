import AppShell from "@/components/AppShell";
import RewardsProgress from "@/components/diner/account/RewardsProgress";
import SignInFirst from "@/components/diner/account/SignInFirst";
import { PageTop } from "@/components/Header";
import { getCurrentTenant } from "@/lib/tenant";
import { currentDiner } from "@/modules/access/guard";
import { readBinding, servingBranch } from "@/modules/branches/context";
import { rewardsView } from "@/modules/customers/profile";

export const dynamic = "force-dynamic";

function Rewards({ title, note, list }) {
  if (!list.length) return null;
  return (
    <section>
      <h2 className="text-xl font-medium">{title}</h2>
      {note && <p className="mt-1 text-[15px] text-muted">{note}</p>}
      <ul className="mt-1 divide-y divide-line/60">
        {list.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-4 py-4 text-[15px]">
            <span className="min-w-0"><span className="block font-semibold [overflow-wrap:anywhere]">{r.title}</span><span className="block text-[13px] text-muted">{r.soldOut ? "Sold out here right now" : r.gives}</span></span>
            <span className="shrink-0 text-right tabular-nums">{r.toGo ? <>{r.toGo} to go<span className="block text-[13px] text-muted">{r.cost} points</span></> : `${r.cost} points`}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function RewardsPage() {
  const cafe = await getCurrentTenant();
  const diner = cafe && (await currentDiner(cafe.id));
  const branch = cafe && (await servingBranch(cafe.id, await readBinding(cafe.id)));
  const view = cafe ? await rewardsView({ tenant: cafe, branch, diner }) : { rewards: [], earnRate: 0 };
  const earn = view.earnRate > 0 ? `You get ${view.earnRate} points for every ₹100 you spend, as soon as the order is paid.` : "";
  const ready = view.rewards.filter((r) => r.toGo === 0 && !r.soldOut);
  const later = view.rewards.filter((r) => !ready.includes(r));

  if (!diner) {
    return (
      <SignInFirst title="Rewards" note={earn || "Sign in to see your points."} next="/rewards" home="/account">
        {later.length > 0 && <div className="pt-7"><Rewards title="What points are worth" list={later} /></div>}
      </SignInFirst>
    );
  }
  return (
    <AppShell>
      <main className="space-y-9 px-5 pb-12">
        <PageTop title="Rewards" home="/account" />
        <div className="sheet p-6"><RewardsProgress points={view.points} tier={view.tier} /></div>
        <Rewards title="Yours now" note="Choose it under “Redeem points” at checkout." list={ready} />
        <Rewards title={ready.length ? "Next" : "Keep collecting"} list={later} />
        {!view.rewards.length && <p className="text-[15px] text-muted">The café hasn’t set up any rewards yet. Your points are kept.</p>}
        {earn && <p className="text-[15px] text-muted">{earn}</p>}
      </main>
    </AppShell>
  );
}
