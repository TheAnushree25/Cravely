"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { queryString, send, useApi } from "@/components/console/api";
import { Button, buttonClass, Confirm, Loaded, Loading, PageHead, Pill, Tabs, useNote } from "@/components/console/kit";
import { useGrant, useMe } from "@/components/console/Shell";
import { CAFE_STATE } from "@/modules/platform/cafeRules";
import { shortDay } from "@/modules/shared/time";
import Overview from "./Overview";
import { Activity, Outlets, Plan, Support, Team } from "./Parts";

// `area` is the right a tab takes. The server asks for the same one.
const TABS = [
  { id: "overview", label: "Overview", show: Overview },
  { id: "outlets", label: "Outlets", show: Outlets },
  { id: "team", label: "Team", area: "users", show: Team },
  { id: "plan", label: "Plan", show: Plan },
  { id: "support", label: "Support", area: "support", show: Support },
  { id: "activity", label: "Activity", area: "audit", show: Activity },
];
const back = { href: "/super/cafes", label: "Cafés" };

const MOVES = {
  open: { title: "Open for guests?", text: "Guests can order from now on. You can suspend the café again at any time.", yes: "Open", done: "The café is open" },
  resume: { title: "Bring it back?", text: "Everything goes back to how it was before it was suspended.", yes: "Bring back", done: "The café is back" },
};

function StateLine({ cafe }) {
  const { tone, label, says } = CAFE_STATE[cafe.state];
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Pill tone={tone}>{label}</Pill>
      <span>{cafe.stopped ? `Since ${shortDay(cafe.stopped.at)}: ${cafe.stopped.reason}` : says}</span>
    </span>
  );
}

function Cafe() {
  const { id } = useParams(), router = useRouter(), params = useSearchParams();
  const areas = useMe()?.areas || {}, canWrite = useGrant("cafes", true);
  const cafe = useApi(`/api/super/tenants/${id}`);
  const [ask, setAsk] = useState(null);
  const [note, say] = useNote();
  const tabs = TABS.filter((t) => !t.area || areas[t.area]);
  const tab = tabs.find((t) => t.id === params.get("tab")) || tabs[0];
  const go = (next) => router.replace(`/super/cafes/${id}${queryString({ tab: next === "overview" ? "" : next })}`, { scroll: false });
  const changed = (text) => { if (text) say(text); cafe.reload(); };
  const move = (name) => setAsk({ ...MOVES[name], work: () => send(`/api/super/tenants/${id}/state`, { body: { move: name } }) });

  return (
    <Loaded of={cafe}>{(c) => (
      <div>
        <PageHead title={c.name} back={back} note={<StateLine cafe={c} />}>
          {c.state === "active" && <a href={c.url} target="_blank" rel="noreferrer" className={buttonClass("plain")}>Visit</a>}
          {canWrite && c.state === "onboarding" && !c.missing.length && <Button onClick={() => move("open")}>Open for guests</Button>}
          {canWrite && c.state === "suspended" && <Button onClick={() => move("resume")}>Bring back</Button>}
        </PageHead>
        <div className="mb-6"><Tabs label="About this café" items={tabs.map(({ id, label }) => ({ id, label }))} value={tab.id} onChange={go} /></div>
        <tab.show cafe={c} canWrite={canWrite} areas={areas} go={go} onChanged={changed} />
        <Confirm ask={ask} onDone={(yes) => { if (yes) changed(ask.done); setAsk(null); }} />
        {note}
      </div>
    )}</Loaded>
  );
}

export default function CafePage() {
  return <Suspense fallback={<Loading />}><Cafe /></Suspense>;
}
