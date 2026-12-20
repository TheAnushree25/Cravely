"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useState } from "react";
import { queryString, useAction, useApi } from "@/components/console/api";
import { Loaded, Loading, PageHead, Pill, Problem } from "@/components/console/kit";
import { useGrant } from "@/components/console/Shell";
import { Conversation, useConversation, useFilters } from "@/components/support/parts";
import { dueText, MOVES, PRIORITIES, STATES } from "@/modules/platform/supportRules";

const Quick = ({ label, children, ...rest }) => (
  <label className="flex items-center gap-2 text-[13px] text-muted">{label}
    <select className="min-h-9 max-w-52 cursor-pointer rounded-full bg-ink/[.055] px-3 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-ink/[.09]" {...rest}>{children}</select>
  </label>
);

// State, priority and who looks after it. A choice shows at once, and gives way to what is
// really kept as soon as the answer is here.
function Standing({ talk, post, write }) {
  const act = useAction(), [wanted, setWanted] = useState({}), t = { ...talk.data, ...wanted }, due = dueText(talk.data);
  const team = useApi(write ? "/api/super/support/choices" : null).data?.team || [];
  const change = (field) => async (e) => {
    if (act.busy) return;
    const next = { [field]: e.target.value };
    setWanted(next);
    await act.run(() => post("update", next));
    setWanted({});
  };
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2">
        {write ? (
          <>
            <Quick label="State" value={t.status} onChange={change("status")}>{[t.status, ...MOVES[t.status]].map((s) => <option key={s} value={s}>{STATES[s]}</option>)}</Quick>
            <Quick label="Priority" value={t.priority} onChange={change("priority")}>{Object.entries(PRIORITIES).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}</Quick>
            <Quick label="Assigned to" value={t.assigneeId || ""} onChange={change("assigneeId")}>
              <option value="">Not assigned</option>
              {t.assigneeId && !team.some((p) => p.id === t.assigneeId) && <option value={t.assigneeId}>{t.assignee}</option>}
              {team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Quick>
          </>
        ) : <p className="text-sm text-muted">{PRIORITIES[t.priority].label} priority, {t.assignee ? `assigned to ${t.assignee}` : "not assigned"}</p>}
        <Pill tone={due.tone}>{due.text}</Pill>
      </div>
      {act.error && <Problem error={act.error} className="mb-6" />}
    </>
  );
}

function Talk() {
  const { id } = useParams(), [filters] = useFilters(), write = useGrant("support", true);
  const { talk, post } = useConversation(`/api/super/support/${id}`);

  return (
    <div className="max-w-3xl">
      <Loaded of={talk}>{(t) => {
        const { cafe } = t, phone = cafe.contactPhone;
        return (
          <>
            <PageHead title={t.subject} back={{ href: `/super/support${queryString(filters)}`, label: "Support" }}
              note={<>
                #{t.no} with <Link href={`/super/cafes/${cafe.id}`} className="font-semibold text-brand-dark underline-offset-2 hover:underline">{cafe.name}</Link>, {cafe.plan} plan{cafe.status === "suspended" && ", suspended"}
                {phone && <> · <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="underline-offset-2 hover:underline">{phone}</a></>}
                {cafe.contactEmail && <> · <a href={`mailto:${cafe.contactEmail}`} className="underline-offset-2 hover:underline">{cafe.contactEmail}</a></>}
              </>} />
            <Standing talk={talk} post={post} write={write} />
            <Conversation data={t} post={post} mine="platform" notes canWrite={write} />
          </>
        );
      }}</Loaded>
    </div>
  );
}

export default function ConversationPage() {
  return <Suspense fallback={<Loading />}><Talk /></Suspense>;
}
