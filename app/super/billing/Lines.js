import { formatINR } from "@/lib/menu";

const Line = ({ label, amount, className = "" }) => (
  <div className={`flex items-baseline justify-between gap-4 ${className}`}><dt>{label}</dt><dd className="tabular-nums">{formatINR(amount)}</dd></div>
);

// What is billed, the tax on it and the total.
export function Lines({ lines, tax, taxPct, total }) {
  return (
    <dl className="space-y-3 text-sm">
      {lines.map((l) => <Line key={l.label} {...l} />)}
      {tax > 0 && <Line label={taxPct ? `GST ${taxPct}%` : "GST"} amount={tax} className="text-muted" />}
      <Line label="Total" amount={total} className="pt-1 text-base font-bold" />
    </dl>
  );
}
