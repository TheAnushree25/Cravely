"use client";

import { useState } from "react";
import { send, useAction, useApi } from "@/components/console/api";
import { Button, Card, Check, Confirm, Empty, Field, Input, Loaded, PageHead, Panel, Photo, Pill, Problem, Select, useNote } from "@/components/console/kit";
import { usePictureProblem } from "@/components/admin/menu/view";
import { MAX } from "@/modules/menu/rules";

const BLANK = { title: "", subtitle: "", imageUrl: "", link: "", active: true };
const nameOf = (b) => b.title || b.subtitle || "Banner without words";

// A banner the way a guest sees it: the picture with the words on it.
function Shown({ banner, dim }) {
  return (
    <span className={`relative block aspect-[21/8] w-full overflow-hidden rounded-2xl transition-opacity duration-150 ${dim ? "opacity-45" : ""}`}>
      <Photo src={banner.imageUrl} className="h-full w-full" />
      {(banner.title || banner.subtitle) && (
        <span className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/60 to-transparent p-4 text-white">
          {banner.title && <span className="text-base font-bold leading-tight">{banner.title}</span>}
          {banner.subtitle && <span className="mt-0.5 text-[13px] opacity-90">{banner.subtitle}</span>}
        </span>
      )}
    </span>
  );
}

function Editor({ banner, at, total, onClose, onSaved }) {
  const isNew = !banner.id;
  const [form, setForm] = useState({ ...banner, place: at });
  const [ask, setAsk] = useState(null);
  const act = useAction();
  const kept = form.imageUrl.startsWith("data:"); // saved inside the banner, before pictures had addresses
  const problem = usePictureProblem(kept ? "" : form.imageUrl);
  const text = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });
  const save = (e) => {
    e.preventDefault();
    act.run(async () => {
      await send(isNew ? "/api/banners" : `/api/banners/${banner.id}`, { method: isNew ? "POST" : "PATCH", body: { ...form, place: Number(form.place) } });
      onSaved(form.active ? "Saved. Guests see it now." : "Saved. Guests can't see this banner.");
    });
  };
  const remove = () => setAsk({
    title: "Delete this banner?", text: "To only hide it for a while, switch it off instead.", yes: "Delete", tone: "danger",
    work: () => send(`/api/banners/${banner.id}`, { method: "DELETE" }),
  });
  return <>
    <Panel open onClose={onClose} title={isNew ? "New banner" : "Banner"}
      footer={<>
        {act.error && <Problem error={act.error} className="w-full" />}
        {!isNew && <Button tone="danger" className="mr-auto" onClick={remove}>Delete</Button>}
        <Button tone="plain" onClick={onClose}>Cancel</Button><Button type="submit" form="banner-form" busy={act.busy} busyText="Saving…">{isNew ? "Add banner" : "Save"}</Button>
      </>}>
      <form id="banner-form" onSubmit={save} className="space-y-5">
        <Shown banner={form} />
        <Field label="Picture address" error={problem} hint="A wide picture works best.">
          <Input required={!kept} inputMode="url" placeholder="https://" maxLength={MAX.address} {...text("imageUrl")} value={kept ? "" : form.imageUrl} />
        </Field>
        <Field label="Title"><Input maxLength={80} placeholder="Monsoon specials" {...text("title")} /></Field>
        <Field label="Text"><Input maxLength={120} placeholder="Masala chai and pakoras, all week" {...text("subtitle")} /></Field>
        <Field label="Link" hint="Where a tap leads: a page of yours like /shop, or an address with https://."><Input inputMode="url" maxLength={MAX.address} {...text("link")} /></Field>
        {total > 1 && (
          <Field label="Place in the row"><Select {...text("place")}>{Array.from({ length: total }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</Select></Field>
        )}
        <Check label="Show it to guests" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
      </form>
    </Panel>
    <Confirm ask={ask} onDone={(yes) => { setAsk(null); if (yes) onSaved("The banner is deleted."); }} />
  </>;
}

export default function BannersPage() {
  const banners = useApi("/api/banners?manage=1");
  const [open, setOpen] = useState(null);
  const [note, say] = useNote();
  const list = banners.data || [];
  return (
    <div>
      <PageHead title="Banners" note="Guests see these at the top of your menu.">
        {list.length > 0 && <Button onClick={() => setOpen(BLANK)}>Add banner</Button>}
      </PageHead>
      <Loaded of={banners}>{(all) => !all.length
        ? <Card flush><Empty title="No banners yet" action={<Button onClick={() => setOpen(BLANK)}>Add a banner</Button>}>Show an offer or something new at the top of your menu.</Empty></Card>
        : (
          <ul className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {all.map((b) => (
              <li key={b.id}>
                <button type="button" onClick={() => setOpen(b)} className="block w-full rounded-2xl text-left">
                  <Shown banner={b} dim={!b.active} />
                  <span className="mt-3 flex items-center justify-between gap-3 px-1 text-sm">
                    <span className="font-bold [overflow-wrap:anywhere]">{nameOf(b)}</span><Pill tone={b.active ? "good" : "calm"}>{b.active ? "Showing" : "Off"}</Pill>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}</Loaded>
      {open && <Editor key={open.id || "new"} banner={open} at={open.id ? list.findIndex((b) => b.id === open.id) + 1 : list.length + 1} total={open.id ? list.length : list.length + 1}
        onClose={() => setOpen(null)} onSaved={(text) => { setOpen(null); banners.reload(); say(text); }} />}
      {note}
    </div>
  );
}
