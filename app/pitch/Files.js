"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction, useApi } from "@/components/console/api";
import { Button, buttonClass, Loaded, Panel, Problem, useNote } from "@/components/console/kit";
import { shortDay } from "@/modules/shared/time";

const KINDS = [
  { kind: "pdf", title: "PDF", about: "What visitors of this page can download.", accept: "application/pdf,.pdf", get: "/api/pitch/download" },
  { kind: "pptx", title: "PowerPoint", about: "Our own file. Visitors never see it.", accept: ".pptx", get: "/api/pitch/source" },
];

async function upload(kind, file) {
  const form = new FormData();
  form.set("kind", kind);
  form.set("file", file);
  const res = await fetch("/api/pitch", { method: "POST", body: form }).catch(() => { throw new Error("You seem to be offline. Check the connection and try again."); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "That didn't work. Please try again.");
  return data;
}

function Decks() {
  const decks = useApi("/api/pitch");
  const router = useRouter();
  const act = useAction();
  const [note, say] = useNote();
  const choose = (kind) => (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) act.run(async () => { const { version } = await upload(kind, file); await decks.reload(); router.refresh(); say(`Version ${version} is in place`); });
  };
  return (
    <Loaded of={decks}>{(data) => (
      <div className="divide-y divide-line/60">
        {KINDS.map(({ kind, title, about, accept, get }) => {
          const now = data[kind];
          return (
            <section key={kind} className="py-6 first:pt-2">
              <h3 className="font-sans font-bold">{title}</h3>
              <p className="mt-0.5 text-sm text-muted">{about}</p>
              <p className="mt-3 text-sm">{now ? `Version ${now.version}, ${shortDay(now.createdAt)}${now.uploadedBy ? `, ${now.uploadedBy}` : ""}` : "Nothing uploaded yet."}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <label className={`${buttonClass("plain")} cursor-pointer focus-within:ring-4 focus-within:ring-brand/20 ${act.busy ? "pointer-events-none opacity-50" : ""}`}>
                  {now ? "Replace" : "Upload"}<input type="file" accept={accept} disabled={act.busy} onChange={choose(kind)} className="sr-only" aria-label={`${now ? "Replace" : "Upload"} the ${title}`} />
                </label>
                {now && <a href={get} className={buttonClass("quiet")}>Download</a>}
              </div>
            </section>
          );
        })}
        {act.busy && <p role="status" className="py-4 text-sm text-muted">Uploading…</p>}
        <Problem error={act.error} className="mt-4" />
        {note}
      </div>
    )}</Loaded>
  );
}

// Only for the team: the files behind the pitch.
export default function Files() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button tone="plain" onClick={() => setOpen(true)}>Deck files</Button>
      <Panel open={open} onClose={() => setOpen(false)} title="Deck files"><Decks /></Panel>
    </>
  );
}
