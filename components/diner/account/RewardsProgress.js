// How many points there are, and how far the next level is.
export default function RewardsProgress({ points, tier }) {
  const { next } = tier;
  const done = next ? Math.max(0, Math.min(100, ((points - tier.min) / (next.min - tier.min)) * 100)) : 100;
  return (
    <div>
      <p className="flex items-baseline gap-2"><span className="font-serif text-[56px] font-medium leading-none tracking-tight tabular-nums">{points.toLocaleString("en-IN")}</span><span className="text-[15px] text-muted">{points === 1 ? "point" : "points"}</span></p>
      <div aria-hidden className="mt-5 h-1.5 overflow-hidden rounded-full bg-ink/[.08]"><div className="h-full rounded-full bg-brand" style={{ width: `${done}%` }} /></div>
      <p className="mt-3 text-[15px]"><span className="font-semibold">{tier.name}</span>{next && <span className="text-muted">, {next.toGo.toLocaleString("en-IN")} more to {next.name}</span>}</p>
    </div>
  );
}
