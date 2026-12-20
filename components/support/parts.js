"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { newKey, queryString, send, useAction, useApi, useSettled } from "@/components/console/api";
import Icon from "@/components/console/Icon";
import { Button, Field, Input, Panel, Problem, Select, Textarea } from "@/components/console/kit";
import { PRIORITIES, TEXT_MAX, TOPICS } from "@/modules/platform/supportRules";
import { clock, friendlyDay } from "@/modules/shared/time";

// What the café's side and our side of support have in common.

/* ----------------------------------- Lists ----------------------------------- */

// Filters live in the address, so a view can be shared and going back returns to it.
export function useFilters() {
  const path = usePathname(), router = useRouter(), filters = Object.fromEntries(useSearchParams());
  const set = useCallback((change) => {
    const now = Object.fromEntries(new URLSearchParams(window.location.search));
    router.replace(`${path}${queryString({ ...now, page: "", ...change })}`, { scroll: false });
  }, [path, router]);
  return [filters, set];
}

// `value` is the search in the address. Typing changes it a moment later, and clearing the
// address empties the box. `told` is what the two last agreed on.
export function SearchBox({ value = "", onChange, ...rest }) {
  const [typed, setTyped] = useState(value), told = useRef(value);
  const settled = useSettled(typed.trim());
  useEffect(() => { if (settled !== told.current) { told.current = settled; onChange(settled); } }, [settled, onChange]);
  useEffect(() => { if (value !== told.current) { told.current = value; setTyped(value); } }, [value]);
  return <Input type="search" maxLength={80} value={typed} onChange={(e) => setTyped(e.target.value)} {...rest} />;
}

export function Pager({ data: { page, size, total }, onPage }) {
  const pages = Math.ceil(total / size);
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 px-1 text-sm text-muted">
      <span className="tabular-nums">Page {page} of {pages}</span>
      <span className="flex gap-2">
        <Button tone="plain" small disabled={page <= 1} onClick={() => onPage(page - 1)}>Back</Button>
        <Button tone="plain" small disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </span>
    </nav>
  );
}

/* ------------------------------ One conversation ------------------------------ */

// Follows what the other side writes. `post` sends a change together with the version that is
// on screen, and reads the latest afterwards, also when the change was refused.
export function useConversation(url) {
  const talk = useApi(url, { every: 30_000 });
  const post = async (path, body) => {
    try { return await send(`${url}/${path}`, { body: { ...body, version: talk.data.version } }); }
    finally { await talk.reload(); }
  };
  return { talk, post };
}

const when = (at) => `${friendlyDay(at)}, ${clock(at)}`;

// `mine` is the side that reads this: its own messages are on the right.
function Messages({ items, mine }) {
  return (
    <ol className="space-y-5">
      {items.map((m) => {
        const time = <time dateTime={m.createdAt}>{when(m.createdAt)}</time>;
        if (m.kind === "event") return <li key={m.id} className="text-center text-[12.5px] text-muted">{m.author} {m.body} · {time}</li>;
        const own = m.side === mine;
        return (
          <li key={m.id} className={`flex flex-col ${own ? "items-end" : "items-start"}`}>
            <div className={`max-w-[88%] whitespace-pre-wrap rounded-[1.25rem] px-4 py-3 text-[15px] leading-relaxed [overflow-wrap:anywhere] sm:max-w-[75%] ${m.internal ? "border border-dashed border-ink/25 bg-accent-tint" : own ? "bg-brand-tint" : "sheet"}`}>
              {m.internal && <p className="mb-1 flex items-center gap-1.5 text-[13px] font-bold"><Icon name="lock" size={15} />Internal note, only our team sees it</p>}
              {m.body}
            </div>
            <p className="mt-1.5 px-1 text-[12.5px] text-muted">{m.author} · {time}</p>
          </li>
        );
      })}
    </ol>
  );
}

// The messages with the one place to write, which stays in view. With `notes` the same words
// can be kept for our own team instead, with a button of its own.
export function Conversation({ data, post, mine, notes, canWrite = true }) {
  const [words, setWords] = useState(""), [told, setTold] = useState("");
  const act = useAction(), key = useRef(null), end = useRef(null), follow = useRef(true);
  const count = data.messages.length, empty = !words.trim();

  // To the newest message, when the page opens and after writing one.
  useEffect(() => { if (follow.current) { follow.current = false; end.current?.scrollIntoView({ block: "nearest" }); } }, [count]);

  // The key stays the same for the same words, so pressing Send again after a lost answer
  // doesn't send them twice.
  const submit = (internal) => act.run(async () => {
    key.current ||= newKey();
    follow.current = true;
    await post("reply", { body: words, internal, key: `${key.current}-${internal ? "note" : "reply"}` });
    key.current = null; setWords(""); setTold(internal ? "Note saved" : "Sent");
  });

  return (
    <>
      <Messages items={data.messages} mine={mine} />
      <div ref={end} className="scroll-mb-56" />
      {canWrite && (
        <form onSubmit={(e) => { e.preventDefault(); e.currentTarget.querySelector("textarea").focus(); submit(false); }} className="sticky bottom-0 z-10 -mx-1 mt-6 bg-canvas px-1 pb-4 pt-2">
          {act.error && <Problem error={act.error} className="mb-2" />}
          <div className="sheet p-3 focus-within:outline focus-within:outline-2 focus-within:outline-brand/40">
            <textarea rows={2} maxLength={TEXT_MAX} value={words} onChange={(e) => { key.current = null; setWords(e.target.value); setTold(""); }}
              aria-label="Your reply" placeholder={data.status === "closed" ? "This is closed. A reply opens it again." : "Write a reply"}
              className="block max-h-52 min-h-[3.5rem] w-full resize-none bg-transparent px-2 py-1 text-[15px] leading-relaxed outline-none [field-sizing:content] placeholder:text-muted" />
            <div className="mt-2 flex flex-wrap justify-end gap-2">
              {notes && <Button tone="plain" disabled={empty || act.busy} onClick={() => submit(true)}><Icon name="lock" size={16} />Save as internal note</Button>}
              <Button type="submit" disabled={empty} busy={act.busy}>{notes ? "Send to the café" : "Send"}</Button>
            </div>
          </div>
          <p role="status" className="sr-only">{told}</p>
        </form>
      )}
    </>
  );
}

// Starts a conversation from either side. `cafes` is given when we write to a café. What was
// typed stays when the panel is closed by mistake.
export function NewConversation({ open, onClose, onOpened, url, title, note, about = "", cafes }) {
  const [form, setForm] = useState({ tenantId: "", about, priority: "medium", subject: "", body: "" });
  const act = useAction(), key = useRef(null);
  const set = (field) => (e) => { key.current = null; setForm({ ...form, [field]: e.target.value }); };
  const submit = (e) => {
    e.preventDefault();
    act.run(async () => onOpened(await send(url, { body: { ...form, key: (key.current ||= newKey()) } })));
  };
  return (
    <Panel open={open} onClose={onClose} title={title} note={note}
      footer={<><Button tone="plain" onClick={onClose}>Cancel</Button><Button type="submit" form="new-conversation" busy={act.busy}>Send</Button></>}>
      <form id="new-conversation" onSubmit={submit} className="space-y-5">
        {cafes && (
          <Field label="Café">
            <Select required value={form.tenantId} onChange={set("tenantId")}><option value="">Choose a café</option>{cafes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          </Field>
        )}
        <Field label="What is it about?">
          <Select required value={form.about} onChange={set("about")}><option value="">Choose one</option>{Object.entries(TOPICS).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}</Select>
        </Field>
        <Field label="How urgent is it?">
          <Select value={form.priority} onChange={set("priority")}>{Object.entries(PRIORITIES).map(([id, p]) => <option key={id} value={id}>{cafes ? `${p.label}, answer within ${p.hours} hours` : p.ask}</option>)}</Select>
        </Field>
        <Field label="Subject"><Input required maxLength={100} value={form.subject} onChange={set("subject")} autoComplete="off" /></Field>
        <Field label="Message"><Textarea required rows={6} maxLength={TEXT_MAX} value={form.body} onChange={set("body")} /></Field>
        {act.error && <Problem error={act.error} />}
      </form>
    </Panel>
  );
}
