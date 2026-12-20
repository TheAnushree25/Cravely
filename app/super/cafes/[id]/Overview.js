"use client";

import { useState } from "react";
import { Button, Card, Figure } from "@/components/console/kit";
import { SWITCHES, toDo } from "@/modules/platform/cafeRules";
import { formatPaise } from "@/modules/shared/money";
import { ago, shortDay } from "@/modules/shared/time";
import Facts from "../Facts";
import { EditDetails, EditSwitches, Suspend } from "./Edit";

function ToDo({ cafe, areas, go }) {
  const list = toDo(cafe);
  const maySee = (tab) => tab && (tab === "team" ? areas.users : tab !== "support" || areas.support);
  return (
    <Card title="To do">
      {list.length ? (
        <ul className="divide-y divide-line/60">
          {list.map((t) => (
            <li key={t.id} className="flex min-h-12 items-center justify-between gap-4 py-2 text-[15px] first:pt-0 last:pb-0">
              <span>{t.text}</span>{maySee(t.tab) && <Button tone="quiet" small onClick={() => go(t.tab)}>Look</Button>}
            </li>
          ))}
        </ul>
      ) : <p className="text-[15px] text-muted">{cafe.state === "onboarding" ? "Everything is ready. It can open for guests." : "Nothing right now."}</p>}
    </Card>
  );
}

// What state the café is in and what needs doing, then its details.
export default function Overview({ cafe, canWrite, areas, go, onChanged }) {
  const [open, setOpen] = useState("");
  const close = () => setOpen(""), done = (text) => { close(); onChanged(text); };
  const edit = (what) => canWrite && <Button tone="quiet" small onClick={() => setOpen(what)}>Change</Button>;
  const { sales } = cafe, link = "text-brand-dark underline-offset-2 hover:underline";

  return (
    <div className="space-y-6">
      <ToDo cafe={cafe} areas={areas} go={go} />
      {cafe.openedAt || cafe.lastOrderAt ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {sales && <Figure label="Sales in 30 days" value={formatPaise(sales.salesPaise)} />}
          {sales && <Figure label="Orders in 30 days" value={sales.orders.toLocaleString("en-IN")} />}
          <Figure label="Last order" value={cafe.lastOrderAt ? ago(cafe.lastOrderAt) : "None yet"} />
        </div>
      ) : null}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card title="Details" action={edit("details")}>
          <Facts rows={[
            ["Web address", <a key="a" href={cafe.url} target="_blank" rel="noreferrer" className={link}>{cafe.url.replace(/^https?:\/\//, "")}</a>],
            ["Address", cafe.address || "Not given"], ["Phone", cafe.phone || "Not given"], ["Email", cafe.email || "Not given"],
            [cafe.openedAt ? "Open since" : "Set up on", shortDay(cafe.openedAt || cafe.since)],
          ]} />
        </Card>
        <Card title="Switched on" action={edit("switches")}>
          <Facts rows={[...SWITCHES.map((s) => [s.label, cafe.switches[s.key] ? "On" : "Off"]), ["AI account", cafe.ai.keySet ? "Its own" : "Ours"]]} />
        </Card>
      </div>
      {canWrite && cafe.state !== "suspended" && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
          <p className="text-sm text-muted">Suspending closes the café at once. You can bring it back.</p>
          <Button tone="danger" onClick={() => setOpen("suspend")}>Suspend</Button>
        </div>
      )}
      {open === "details" && <EditDetails cafe={cafe} onClose={close} onDone={done} />}
      {open === "switches" && <EditSwitches cafe={cafe} onClose={close} onDone={done} />}
      {open === "suspend" && <Suspend cafe={cafe} onClose={close} onDone={done} />}
    </div>
  );
}
