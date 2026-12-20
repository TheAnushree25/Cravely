// Labels and values under each other: rows = [["Phone", "+91 …"], …]
export default function Facts({ rows }) {
  return (
    <dl className="divide-y divide-line/60 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-6 py-3 first:pt-0 last:pb-0">
          <dt className="shrink-0 text-muted">{label}</dt><dd className="min-w-0 text-right font-semibold [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
