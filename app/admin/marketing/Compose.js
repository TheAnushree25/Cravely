"use client";

import { useRef, useState } from "react";
import { send, useAction } from "@/components/console/api";
import { Button, Card, Confirm, Problem, Textarea } from "@/components/console/kit";
import { BODY_MAX, personalize, PLACEHOLDERS } from "@/modules/marketing/rules";
import { useRetryKey } from "../customers/parts";

export const number = (n) => n.toLocaleString("en-IN");
export const people = (n) => `${number(n)} ${n === 1 ? "person" : "people"}`;

const NOBODY = { name: "", points: 0, toReward: 0, tier: "" };

const Step = ({ n, title, children }) => (
  <section className="py-7 first:pt-1 last:pb-1">
    <h2 className="mb-4 flex items-center gap-3 font-sans text-[15px] font-bold"><span className="grid h-7 w-7 place-items-center rounded-full bg-brand-tint text-[13px] text-brand-dark">{n}</span>{title}</h2>
    {children}
  </section>
);

// How the message looks on a guest's phone.
const Phone = ({ brand, children }) => (
  <div className="mx-auto w-full max-w-[19rem] rounded-[2.5rem] bg-ink p-2.5 shadow-pop">
    <div className="overflow-hidden rounded-[2rem] bg-canvas">
      <div className="flex items-center gap-3 bg-brand-dark px-5 pb-3 pt-5 text-white">
        <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/15 font-serif text-lg">{[...brand][0]}</span>
        <span className="truncate text-sm font-semibold">{brand}</span>
      </div>
      <div className="flex min-h-[20rem] flex-col px-4 py-5">
        {children && <p className="max-w-[92%] self-start whitespace-pre-wrap rounded-2xl rounded-tl-md bg-white px-3.5 py-2.5 text-[14px] leading-relaxed shadow-card [overflow-wrap:anywhere]">{children}</p>}
      </div>
    </div>
  </div>
);

const Groups = ({ groups, value, onChange }) => (
  <div role="radiogroup" aria-label="Who gets it" className="grid gap-x-8 sm:grid-cols-2">
    {groups.map((g) => (
      <label key={g.id} className={`flex min-h-14 cursor-pointer items-center gap-3 border-b border-line/50 py-2 text-sm ${g.people ? "" : "text-muted"}`}>
        <input type="radio" name="group" checked={g.id === value} onChange={() => onChange(g.id)} className="h-4 w-4 shrink-0 accent-[rgb(var(--brand))]" />
        <span className="min-w-0 flex-1"><span className="block font-semibold">{g.label}</span><span className="block text-[13px] text-muted">{g.note}</span></span>
        <span className="tabular-nums">{number(g.people)}</span>
      </label>
    ))}
  </div>
);

// Three steps on one page: who gets it, what it says, and sending it.
export default function Compose({ data, onSent, reload }) {
  const [id, setId] = useState("all"), [own, setOwn] = useState(null), [at, setAt] = useState(0), [ask, setAsk] = useState(null);
  const box = useRef(null), act = useAction();
  // Until something is typed, the text follows the group with a sentence to start from.
  const group = data.groups.find((g) => g.id === id) || data.groups[0], words = own ?? group.start;
  const sample = group.samples[at % Math.max(1, group.samples.length)];
  const retry = useRetryKey(JSON.stringify([group.id, words, group.people]));

  function insert(key) {
    const area = box.current.querySelector("textarea"), from = area.selectionStart, piece = `{${key}}`;
    setOwn((words.slice(0, from) + piece + words.slice(area.selectionEnd)).slice(0, BODY_MAX));
    requestAnimationFrame(() => { area.focus(); area.setSelectionRange(from + piece.length, from + piece.length); });
  }
  const suggest = () => act.run(async () => setOwn((await send("/api/campaigns/suggest", { body: { segment: group.id, template: own || "" } })).template));
  const confirm = () => setAsk({
    title: `Send to ${people(group.people)}?`, yes: "Send",
    text: data.demo ? "You are in demo mode: the messages are written down under Sent, but nobody receives them." : "It goes out on WhatsApp in the next few minutes and can't be taken back.",
    work: async () => {
      let made;
      try { made = await send("/api/campaigns", { body: { segment: group.id, template: words, people: group.people, key: retry.key } }); }
      catch (e) { if (e.status === 409) reload(); throw e; }
      retry.renew();
      onSent(made);
    },
  });

  return (
    <div className="space-y-6">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
        <Card>
          <div className="divide-y divide-line/60">
            <Step n="1" title="Who gets it">
              <Groups groups={data.groups} value={group.id} onChange={(next) => { setId(next); setAt(0); }} />
              {data.left > 0 && <p className="mt-4 text-[13px] text-muted">{people(data.left)} {data.left === 1 ? "is" : "are"} left out: no phone number, or they don&apos;t want messages.</p>}
            </Step>
            <Step n="2" title="What it says">
              <div ref={box}><Textarea aria-label="Message" rows={6} maxLength={BODY_MAX} value={words} onChange={(e) => setOwn(e.target.value)} className="text-[15px] leading-relaxed" /></div>
              <div className="mt-2 flex flex-wrap items-center gap-1">
                <span className="mr-1 text-[13px] text-muted">Add</span>
                {Object.entries(PLACEHOLDERS).filter(([key]) => key !== "toReward" || data.rewards).map(([key, label]) => <Button key={key} tone="quiet" small onClick={() => insert(key)}>{label}</Button>)}
                {data.ai && <Button tone="plain" small busy={act.busy} busyText="Writing…" className="ml-auto" onClick={suggest}>Write it for me</Button>}
              </div>
              <Problem error={act.error} className="mt-3" />
            </Step>
          </div>
        </Card>
        <div className="lg:sticky lg:top-6">
          <Phone brand={data.brand}>{personalize(words, sample || NOBODY, data.brand)}</Phone>
          <p className="mt-4 text-center text-[13px] text-muted">
            {sample ? `As ${sample.name || "a guest without a name"} gets it` : "Nobody is in this group yet"}
            {group.samples.length > 1 && <button type="button" onClick={() => setAt(at + 1)} className="ml-2 min-h-9 font-semibold text-brand-dark underline-offset-2 hover:underline">Show another</button>}
          </p>
        </div>
      </div>
      <div className="sheet sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
        <p className="text-sm text-muted"><span className="mr-1.5 font-serif text-2xl font-medium tabular-nums text-ink">{people(group.people)}</span>{data.demo ? "in demo mode, so nobody really gets it" : "will get it"}</p>
        <Button disabled={!group.people || !words.trim()} onClick={confirm}>Send</Button>
      </div>
      <Confirm ask={ask} onDone={() => setAsk(null)} />
    </div>
  );
}
