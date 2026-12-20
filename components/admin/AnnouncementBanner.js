"use client";

import { useEffect, useRef, useState } from "react";
import { send, useAction, useApi } from "@/components/console/api";
import Icon from "@/components/console/Icon";
import { Button } from "@/components/console/kit";

const URL = "/api/admin/announcements";

// One announcement as a café sees it. The form that writes them shows the same line.
export function NewsLine({ title, body, more = 0, error, onGot, onDismiss }) {
  return (
    <section aria-label="News from Cravely" className="bg-accent-tint text-sm">
      <div className="mx-auto max-w-[1200px] px-4 py-1.5 sm:px-6 lg:px-9">
        <div className="flex flex-wrap items-center justify-end gap-x-3">
          <Icon name="megaphone" size={19} className="shrink-0 text-brand" />
          <p className="min-w-0 flex-1 basis-64 py-1.5 [overflow-wrap:anywhere]"><strong className="font-bold">{title}</strong> <span className="ml-1 text-ink/80">{body}</span></p>
          {more > 0 && <span className="text-[13px] text-muted">{more} more</span>}
          <Button tone="quiet" small onClick={onGot}>Got it</Button>
          <button type="button" aria-label="Dismiss" onClick={onDismiss} className="-mr-2 grid h-9 w-9 place-items-center rounded-full text-muted transition-colors duration-150 hover:bg-ink/[.06] hover:text-ink"><Icon name="close" size={18} /></button>
        </div>
        {error && <p role="alert" className="pb-1.5 text-[13px] font-medium text-error">{error}</p>}
      </div>
    </section>
  );
}

// News above every page of the café's console, one at a time, the newest first.
export default function AnnouncementBanner() {
  const news = useApi(URL, { every: 5 * 60_000 }), act = useAction();
  const [closed, setClosed] = useState([]); // an answer that was already on its way must not bring one back
  const seen = useRef(new Set());
  const open = (news.data?.rows || []).filter((a) => !closed.includes(a.id)), now = open[0], id = now?.id;

  useEffect(() => {
    if (!id || seen.current.has(id)) return;
    seen.current.add(id);
    send(URL, { body: { id, action: "seen" } }).catch(() => seen.current.delete(id));
  }, [id]);

  const close = (action) => act.run(async () => {
    await send(URL, { body: { id, action } });
    if (open.length === 1) document.getElementById("page")?.focus({ preventScroll: true }); // its buttons go away
    setClosed((ids) => [...ids, id]);
  });

  return (
    <div aria-live="polite">
      {now && <NewsLine title={now.title} body={now.body} more={open.length - 1} error={act.error} onGot={() => close("ack")} onDismiss={() => close("dismiss")} />}
    </div>
  );
}
