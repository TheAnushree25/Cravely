"use client";

import { useEffect, useRef, useState } from "react";
import { send, useApi } from "@/components/console/api";
import Icon from "@/components/console/Icon";
import { BellButton, Button, Empty, Loaded, Panel } from "@/components/console/kit";

const URL = "/api/admin/announcements";

// One announcement as a café sees it. The form that writes them shows the same card.
export function NewsLine({ title, body, busy, error, onGot, onDismiss }) {
  return (
    <article className="rounded-2xl bg-accent-tint p-4 text-sm ring-1 ring-inset ring-accent">
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-brand"><Icon name="megaphone" size={18} /></span>
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <h3 className="font-semibold leading-snug">{title}</h3>
          <p className="mt-1 leading-relaxed text-ink/80">{body}</p>
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button tone="quiet" small disabled={busy} onClick={onDismiss}>Dismiss</Button>
        <Button small busy={busy} busyText="Saving…" onClick={onGot}>Got it</Button>
      </div>
      {error && <p role="alert" className="mt-2 text-[13px] font-medium text-error">{error}</p>}
    </article>
  );
}

// News from Cravely behind the bell at the top of every page of the café's console, the
// newest first. The bell has a dot while any is still open.
export default function NewsBell() {
  const news = useApi(URL, { every: 5 * 60_000 });
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState([]); // an answer that was already on its way must not bring one back
  const [busy, setBusy] = useState("");
  const [failed, setFailed] = useState({ id: "", error: "" });
  const seen = useRef(new Set());
  const rows = (news.data?.rows || []).filter((a) => !closed.includes(a.id));
  const ids = rows.map((a) => a.id).join();

  // What is open in front of someone counts as seen.
  useEffect(() => {
    if (!open) return;
    for (const id of ids.split(",").filter(Boolean)) {
      if (seen.current.has(id)) continue;
      seen.current.add(id);
      send(URL, { body: { id, action: "seen" } }).catch(() => seen.current.delete(id));
    }
  }, [open, ids]);

  async function close(id, action) {
    if (busy) return;
    setBusy(id); setFailed({ id: "", error: "" });
    try { await send(URL, { body: { id, action } }); setClosed((all) => [...all, id]); }
    catch (e) { setFailed({ id, error: e.message || "That didn't work. Please try again." }); }
    finally { setBusy(""); }
  }

  return (
    <>
      <BellButton count={rows.length} label="News from Cravely" onClick={() => setOpen(true)} />
      <Panel open={open} onClose={() => setOpen(false)} title="News from Cravely" note={rows.length ? `${rows.length} to read` : "Nothing new"}>
        <Loaded of={news}>{() => (rows.length
          ? <div className="space-y-3">{rows.map((a) => <NewsLine key={a.id} title={a.title} body={a.body} busy={busy === a.id} error={failed.id === a.id ? failed.error : ""} onGot={() => close(a.id, "ack")} onDismiss={() => close(a.id, "dismiss")} />)}</div>
          : <Empty title="You're all caught up">News from Cravely shows up here.</Empty>)}</Loaded>
      </Panel>
    </>
  );
}
