"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { queryString, useAction } from "@/components/console/api";
import { Button, Loaded, Loading, PageHead, Pill, Problem } from "@/components/console/kit";
import { Conversation, useConversation, useFilters } from "@/components/support/parts";
import { CAFE_STATES } from "@/modules/platform/supportRules";
import { longDay } from "@/modules/shared/time";

function Talk() {
  const { id } = useParams(), [filters] = useFilters();
  const { talk, post } = useConversation(`/api/admin/support/${id}`), act = useAction();

  return (
    <div className="max-w-3xl">
      <Loaded of={talk}>{(t) => {
        const closed = t.status === "closed";
        return (
          <>
            <PageHead title={t.subject} note={`Number ${t.no}, since ${longDay(t.createdAt)}`} back={{ href: `/admin/support${queryString(filters)}`, label: "Support" }}>
              <Pill tone={CAFE_STATES[t.status].tone}>{CAFE_STATES[t.status].label}</Pill>
              <Button tone="plain" small busy={act.busy} onClick={() => act.run(() => post("update", { status: closed ? "open" : "closed" }))}>{closed ? "Open again" : "Close"}</Button>
            </PageHead>
            {act.error && <Problem error={act.error} className="mb-6" />}
            <Conversation data={t} post={post} mine="cafe" />
          </>
        );
      }}</Loaded>
    </div>
  );
}

export default function ConversationPage() {
  return <Suspense fallback={<Loading />}><Talk /></Suspense>;
}
