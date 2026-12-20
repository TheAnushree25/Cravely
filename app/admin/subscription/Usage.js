import { overLimit } from "@/modules/platform/billingRules";

function Bar({ label, of }) {
  const over = overLimit(of);
  return (
    <li>
      <div className="flex justify-between gap-4">
        <span>{label}</span>
        <span className={over ? "font-semibold text-error" : "text-muted"}>{of.used}{of.limit === null ? ", no limit" : ` of ${of.limit}`}</span>
      </div>
      {of.limit !== null && (
        <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-line/70">
          <div className={`h-full rounded-full ${over ? "bg-error" : "bg-brand/55"}`} style={{ width: `${Math.min(100, (of.used / of.limit) * 100)}%` }} />
        </div>
      )}
    </li>
  );
}

// What a café uses of its plan, for the café itself and for the platform team.
export default function Usage({ usage }) {
  return <ul className="space-y-4 text-sm"><Bar label="Outlets" of={usage.outlets} /><Bar label="People in the team" of={usage.staff} /></ul>;
}
