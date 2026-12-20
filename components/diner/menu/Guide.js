"use client";

import { useEffect, useRef, useState } from "react";
import AppShell from "@/components/AppShell";
import { send } from "@/components/console/api";
import { Empty, LinkButton, Problem } from "@/components/console/kit";
import { PageTop } from "@/components/Header";
import { ItemRow } from "@/components/ProductCard";
import { MESSAGE_MAX, QUESTION_MAX, QUICK_PROMPTS } from "@/lib/ai";

// The conversation stays while the guest looks at an item and comes back.
let kept = { asked: null };

export const GuideOff = () => (
  <main className="px-5 pb-12"><PageTop title="Help me choose" home="/menu" /><Empty title="The guide is switched off here" action={<LinkButton href="/menu">Browse the menu</LinkButton>}>The team is happy to help.</Empty></main>
);

// `asked` and `talk` come from the address (/ai?q=…), so this also works before any script has loaded.
export default function Guide({ asked, talk: start }) {
  const [talk, setTalk] = useState(() => (kept.asked === asked ? kept.talk : start));
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [off, setOff] = useState(false);
  const last = useRef(null);
  useEffect(() => setLive(true), []);
  useEffect(() => {
    kept = { asked, talk };
    if (talk.length > 2) last.current?.scrollIntoView({ block: "center" });
  }, [asked, talk]);

  async function ask(query) {
    if (!query.trim() || busy) return false;
    setBusy(true); setError("");
    const before = talk;
    setTalk([...before, { from: "me", text: query }]);
    try {
      const { intro, picks } = await send("/api/ai", { body: { query, history: before.slice(-6).map(({ from, text }) => ({ from, text })) } });
      setTalk((t) => [...t, { from: "guide", text: intro, picks }]);
      setBusy(false);
      return true;
    } catch (e) {
      setTalk(before);
      if (e.data?.code === "GUIDE_OFF") setOff(true);
      setError(e.message);
      setBusy(false);
      return false;
    }
  }
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    if (await ask(form.q.value)) form.reset();
  }
  if (off) return <AppShell><GuideOff /></AppShell>;
  return (
    <AppShell action={(
      <form action="/ai" onSubmit={submit} className="table-flow flex gap-2">
        <input key={asked} name="q" required maxLength={live ? MESSAGE_MAX : QUESTION_MAX} autoComplete="off" aria-label="Your question" placeholder="Something cold, not too sweet" className="min-h-12 w-full flex-1 rounded-full bg-ink/[.05] px-5 outline-none focus:ring-2 focus:ring-brand/30" />
        <button disabled={busy} className="table-primary min-h-12 shrink-0 rounded-full px-6 text-[15px] font-bold disabled:opacity-60">Ask</button>
      </form>
    )}>
      <main className="px-5 pb-10">
        <PageTop title="What do you feel like?" home="/menu" />
        <nav aria-label="Ideas" className="mt-5 flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((p) => (
            <a key={p.id} href={`/ai?q=${encodeURIComponent(p.label)}`} onClick={(e) => { e.preventDefault(); ask(p.label); }} className="inline-flex min-h-11 items-center rounded-full bg-ink/[.05] px-4 text-[15px] font-semibold transition-colors duration-150 hover:bg-ink/10">{p.label}</a>
          ))}
        </nav>
        <div aria-live="polite" className="mt-8 space-y-6">
          {talk.map((m, i) => (m.from === "me" ? (
            <p key={i} ref={i >= talk.length - 2 ? last : undefined} className="ml-auto w-fit max-w-[85%] rounded-3xl bg-brand-tint px-5 py-3 text-[15px] text-brand-dark [overflow-wrap:anywhere]">{m.text}</p>
          ) : (
            <div key={i}>
              <p className="text-[15px] leading-relaxed">{m.text}</p>
              <ul className="divide-y divide-line/60">{m.picks.map((p) => <ItemRow key={p.item.id} item={p.item} note={p.why} />)}</ul>
            </div>
          )))}
          {busy && <p className="waiting text-[15px] text-muted">Looking at the menu</p>}
        </div>
        <Problem error={error} className="mt-6" />
      </main>
    </AppShell>
  );
}
