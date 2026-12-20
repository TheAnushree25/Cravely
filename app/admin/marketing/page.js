"use client";

import { Suspense, useState } from "react";
import { useApi } from "@/components/console/api";
import { Button, Loaded, Loading, PageHead, Tabs, useNote } from "@/components/console/kit";
import { useAddress } from "../analytics/parts";
import Compose, { people } from "./Compose";
import Sent from "./Sent";
import Settings from "./Settings";

const about = ({ broken, demo }) => broken ? "The saved key can't be read, so nothing is sent. Enter it again in Settings."
  : demo ? "Demo mode: nothing is really sent until you connect WhatsApp."
  : "Messages to guests who said yes to them.";

function Marketing() {
  const [fields, set] = useAddress();
  const [settings, setSettings] = useState(false), [round, setRound] = useState(0);
  const [note, say] = useNote();
  const page = useApi("/api/campaigns"), view = fields.view === "sent" ? "sent" : "new";
  const sent = (made) => {
    setRound(round + 1);
    set({ view: "sent" });
    say(page.data.demo ? `Written down for ${people(made.people)}` : `On its way to ${people(made.people)}`);
    page.reload();
  };
  return (
    <>
      <PageHead title="WhatsApp" note={page.data ? about(page.data) : "\u00a0"}><Button tone="plain" onClick={() => setSettings(true)}>Settings</Button></PageHead>
      <div className="space-y-6">
        <Tabs label="Show" value={view} onChange={(v) => set({ view: v === "sent" ? v : "" })} items={[{ id: "new", label: "New message" }, { id: "sent", label: "Sent" }]} />
        {view === "sent" ? <Sent /> : <Loaded of={page}>{(data) => <Compose key={round} data={data} onSent={sent} reload={page.reload} />}</Loaded>}
      </div>
      <Settings open={settings} onClose={() => setSettings(false)} onSaved={() => { setSettings(false); say("Settings saved"); page.reload(); }} />
      {note}
    </>
  );
}

export default function MarketingPage() {
  return <Suspense fallback={<Loading />}><Marketing /></Suspense>;
}
