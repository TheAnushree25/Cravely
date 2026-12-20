"use client";

import { useEffect, useState } from "react";
import { send, useAction, useApi } from "@/components/console/api";
import { Button, Card, Empty, Loaded, Panel, Pill, Problem, Table } from "@/components/console/kit";
import { ago, stamp } from "@/modules/shared/time";
import { number, people } from "./Compose";

function Result({ c }) {
  if (c.sending) return <Pill tone="info">Sending, {number(c.waiting)} to go</Pill>;
  return (
    <>
      <Pill tone={c.sent ? "good" : "calm"}>{c.sent ? `${number(c.sent)} sent` : c.demo ? "Demo" : "Not sent"}</Pill>
      {c.missed > 0 && <span className="text-[13px] text-muted sm:mt-1 sm:block"> {number(c.missed)} didn&apos;t get it</span>}
    </>
  );
}

function Details({ c }) {
  const facts = [["Chosen", c.people], ["Sent", c.sent], ["Demo mode, not really sent", c.demo], ["Still to go", c.waiting], ...c.reasons.map((r) => [r.why, r.count])];
  return (
    <div className="space-y-6">
      <p className="whitespace-pre-wrap text-[15px] leading-relaxed [overflow-wrap:anywhere]">{c.text}</p>
      <dl className="divide-y divide-line/60 text-sm">
        {facts.filter(([, n], i) => i === 0 || n > 0).map(([label, n]) => (
          <div key={label} className="flex justify-between gap-4 py-3"><dt className="text-muted">{label}</dt><dd className="font-semibold tabular-nums">{number(n)}</dd></div>
        ))}
      </dl>
    </div>
  );
}

export default function Sent() {
  const [sending, setSending] = useState(false), [older, setOlder] = useState(null), [open, setOpen] = useState("");
  const sent = useApi("/api/campaigns?view=sent", { every: sending ? 10_000 : 0 }), act = useAction();
  const busy = !!sent.data?.rows.some((c) => c.sending);
  useEffect(() => setSending(busy), [busy]);
  const next = older ? older.next : sent.data?.next;
  const more = () => act.run(async () => {
    const page = await send(`/api/campaigns?view=sent&cursor=${next}`, { method: "GET" });
    setOlder({ rows: [...(older?.rows || []), ...page.rows], next: page.next });
  });
  return (
    <Loaded of={sent}>
      {(data) => {
        const rows = [...data.rows, ...(older?.rows || []).filter((r) => !data.rows.some((n) => n.id === r.id))], c = rows.find((r) => r.id === open);
        return (
          <div className="space-y-5">
            <Card flush>
              <Table label="Sent messages" rows={rows} onOpen={(r) => setOpen(r.id)} empty={<Empty title="Nothing sent yet">Your messages, and how many guests got them, show up here.</Empty>}
                columns={[
                  { key: "text", label: "Message", className: "max-w-md", cell: (r) => <span className="line-clamp-2">{r.text}</span> },
                  { key: "group", label: "To", cell: (r) => <>{r.group} <span className="text-[13px] text-muted sm:block">{people(r.people)}</span></> },
                  { key: "result", label: "Result", cell: (r) => <Result c={r} /> },
                  { key: "at", label: "When", end: true, cell: (r) => <span className="text-[13px] text-muted">{ago(r.at)}</span> },
                ]} />
            </Card>
            <Problem error={act.error} />
            {next && <div className="text-center"><Button tone="plain" busy={act.busy} onClick={more}>Show older</Button></div>}
            <Panel open={!!c} onClose={() => setOpen("")} title={c?.group || ""} note={c && stamp(c.at)}>{c && <Details c={c} />}</Panel>
          </div>
        );
      }}
    </Loaded>
  );
}
