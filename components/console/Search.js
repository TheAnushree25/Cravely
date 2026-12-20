"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { send, useSettled } from "./api";
import Icon from "./Icon";
import { inputClass } from "./plain";

// One search box for a whole console. `url` answers ?q= (2 to 120 characters) with
//   { groups: [{ id, label, items: [{ id, title, note?, href }], failed?: true }] }
// and only ever sends what this person may open.
export function SearchBox({ url, onPick, autoFocus, start = "", hint = "Search" }) {
  const router = useRouter();
  const id = useId();
  const [q, setQ] = useState(start);
  const [state, setState] = useState({ groups: null, error: "", busy: false });
  const [on, setOn] = useState(0);
  const settled = useSettled(q.trim(), 250);
  const list = useRef(null);
  const items = (state.groups || []).flatMap((g) => g.items);

  useEffect(() => {
    if (settled.length < 2) { setState({ groups: null, error: "", busy: false }); return; }
    const stop = new AbortController();
    setState((s) => ({ ...s, busy: true }));
    send(`${url}?q=${encodeURIComponent(settled.slice(0, 120))}`, { method: "GET", signal: stop.signal })
      .then((d) => { setState({ groups: d.groups || [], error: "", busy: false }); setOn(0); })
      .catch((e) => { if (e.name !== "AbortError") setState({ groups: null, error: e.message, busy: false }); });
    return () => stop.abort();
  }, [settled, url]);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [on]);

  const open = (item) => { onPick?.(); router.push(item.href); };
  const keys = (e) => {
    if (!items.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOn((on + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length); }
    if (e.key === "Enter" && items[on]) { e.preventDefault(); open(items[on]); }
  };

  let n = -1;
  return (
    <div>
      <input autoFocus={autoFocus} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={keys} maxLength={120} placeholder={hint} aria-label={hint}
        role="combobox" aria-expanded={items.length > 0} aria-controls={id} aria-autocomplete="list" aria-activedescendant={items.length ? `${id}-${on}` : undefined}
        type="text" inputMode="search" enterKeyHint="search" autoComplete="off" spellCheck={false} className={inputClass} />
      <p role="status" className="px-1 pt-3 text-[13px] text-muted empty:hidden">
        {state.error ? "" : q.trim().length < 2 ? "Type at least two letters." : state.busy && !state.groups ? "Looking…" : state.groups && !items.length && !state.groups.some((g) => g.failed) ? `Nothing matches “${settled}”.` : ""}
      </p>
      {state.error && <p role="alert" className="mt-3 rounded-xl bg-error-tint px-4 py-3 text-sm font-medium text-error">{state.error}</p>}
      <div id={id} role="listbox" aria-label="Results" ref={list} className="mt-1">
        {(state.groups || []).filter((g) => g.items.length || g.failed).map((g) => (
          <div key={g.id} role="group" aria-label={g.label} className="pt-3">
            <p className="px-3 pb-1 text-[12px] font-semibold text-muted">{g.label}</p>
            {g.failed && <p className="px-3 py-2 text-sm text-error">This part could not be searched just now.</p>}
            {g.items.map((item) => {
              const mine = ++n;
              return (
                <button key={item.id} type="button" id={`${id}-${mine}`} role="option" aria-selected={mine === on} tabIndex={-1} onPointerMove={() => setOn(mine)} onClick={() => open(item)}
                  className={`block w-full rounded-xl px-3 py-2.5 text-left ${mine === on ? "bg-brand-tint" : ""}`}>
                  <span className="block truncate text-sm font-semibold">{item.title}</span>
                  {item.note && <span className="block truncate text-[13px] text-muted">{item.note}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

// The button in a console's menu, and the box it opens. Ctrl+K (or ⌘K) does the same.
export default function Search({ url, dark, hint }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    const key = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(true); } };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => { const d = box.current; if (open && !d.open) d.showModal(); else if (!open && d.open) d.close(); }, [open]);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`mb-4 flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border px-3 text-sm ${dark ? "border-white/20 text-white/70 hover:bg-white/10" : "border-line bg-white text-muted hover:border-ink/25"}`}>
        <span className="flex min-w-0 items-center gap-2.5"><Icon name="search" size={18} /><span className="truncate">Search</span></span><kbd className="shrink-0 whitespace-nowrap font-sans text-[12px] opacity-60">Ctrl K</kbd>
      </button>
      <dialog ref={box} aria-label={hint} onCancel={(e) => { e.preventDefault(); setOpen(false); }} onMouseDown={(e) => { if (e.target === box.current) setOpen(false); }}
        className="mx-auto mt-[10dvh] max-h-[75dvh] w-[calc(100%-2rem)] max-w-xl rounded-2xl bg-white p-0 text-ink shadow-pop backdrop:bg-ink/30 backdrop:backdrop-blur-[2px]">
        {open && <div className="p-4"><SearchBox url={url} hint={hint} autoFocus onPick={() => setOpen(false)} /></div>}
      </dialog>
    </>
  );
}
