"use client";

import { Fragment, useEffect, useState } from "react";
import { send, useAction, useApi, useSettled } from "@/components/console/api";
import Icon from "@/components/console/Icon";
import { Button, Check, Confirm, Field, Input, Loaded, More, Panel, Photo, Problem, Select, Textarea } from "@/components/console/kit";
import { imageFor } from "@/lib/foodImages";
import { DIET_META } from "@/lib/foodIntel";
import { formatINR } from "@/lib/menu";
import { dietOf, MAX, NUTRITION, words } from "@/modules/menu/rules";
import { usePictureProblem } from "./view";

const shown = (n) => (n === null ? "" : String(n));
const NUMBERS = [...NUTRITION.map(([key]) => key), "prepMins"];

// Every field as the text somebody can type.
const typed = ({ form, outlets }) => ({
  ...form, newCategory: "", price: String(form.price), stockQty: shown(form.stockQty),
  ...Object.fromEntries(NUMBERS.map((k) => [k, shown(form[k])])),
  ...Object.fromEntries(["ingredients", "allergens", "tags"].map((k) => [k, form[k].join(", ")])),
  sizes: form.sizes.length === 1 && form.sizes[0].name === "Regular" ? [] : form.sizes.map((s) => ({ name: s.name, extra: s.extra ? String(s.extra) : "" })),
  outlets: outlets.map((o) => ({ ...o, price: String(o.price) })),
});
const blank = (categoryId, outlets) => ({
  name: "", categoryId, newCategory: "", price: "", img: "", desc: "", veg: true, live: true, signature: false, type: "food", stockQty: "", origin: "", aiTip: "",
  ...Object.fromEntries(NUMBERS.map((k) => [k, ""])), ingredients: "", allergens: "", tags: "", diet: [], sizes: [],
  outlets: outlets.map((o) => ({ ...o, listed: true, price: "" })),
});

function Picture({ form, change, category }) {
  const [open, setOpen] = useState(false);
  const name = useSettled(form.name.trim());
  const kept = form.img.startsWith("data:"); // saved inside the item, before pictures had addresses
  const problem = usePictureProblem(kept ? "" : form.img);
  return (
    <div>
      <div className="relative">
        <Photo src={form.img || (name && imageFor(name, category))} className="aspect-[16/9] w-full rounded-2xl" />
        {!open && <Button small tone="plain" className="absolute bottom-3 right-3" onClick={() => setOpen(true)}>{form.img ? "Change photo" : "Use your own photo"}</Button>}
      </div>
      {open && (
        <Field className="mt-4" label="Photo address" error={problem} hint={form.img ? "" : "Guests see a stock photo until you add your own."}>
          <Input autoFocus inputMode="url" placeholder="https://" maxLength={MAX.address} value={kept ? "" : form.img} onChange={(e) => change({ img: e.target.value })} />
        </Field>
      )}
    </div>
  );
}

function Description({ form, change, category, ai }) {
  const act = useAction();
  const [idea, setIdea] = useState("");
  const ask = () => act.run(async () => setIdea((await send("/api/admin/menu/copy", { body: { name: form.name, category, ingredients: form.ingredients, desc: form.desc } })).suggestion));
  return (
    <div>
      <Field label="Description"><Textarea rows={3} maxLength={MAX.desc} value={form.desc} onChange={(e) => change({ desc: e.target.value })} /></Field>
      <div role="status">
        {idea && (
          <div className="mt-2 rounded-xl bg-canvas px-4 py-3 text-sm">
            <p>{idea}</p>
            <Button small tone="quiet" className="-ml-3 mt-1" onClick={() => { change({ desc: idea }); setIdea(""); }}>Use this</Button>
          </div>
        )}
      </div>
      {act.error && <Problem error={act.error} className="mt-2" />}
      {ai && <Button small tone="quiet" className="-ml-3 mt-1" busy={act.busy} busyText="Writing…" disabled={!form.name.trim()} onClick={ask}>{idea ? "Suggest another" : "Suggest a description"}</Button>}
    </div>
  );
}

function Sizes({ sizes, price, onChange }) {
  const edit = (at, change) => onChange(sizes.map((s, i) => (i === at ? { ...s, ...change } : s)));
  const add = () => onChange([...(sizes.length ? sizes : [{ name: "Regular", extra: "" }]), { name: "", extra: "" }]);
  const head = "text-[13px] font-semibold text-muted";
  return (
    <>
      {sizes.length > 0 && (
        <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_4rem_2.5rem] items-center gap-x-2 gap-y-2.5 text-sm">
          <span className={head}>Size</span><span className={head}>More or less</span><span className={`${head} text-right`}>Price</span><span />
          {sizes.map((s, i) => (
            <Fragment key={i}>
              <Input aria-label={`Name of size ${i + 1}`} placeholder="Large" maxLength={MAX.size} value={s.name} onChange={(e) => edit(i, { name: e.target.value })} />
              <Input aria-label={`How much more or less ${s.name || `size ${i + 1}`} costs`} placeholder="0" maxLength={7} value={s.extra} onChange={(e) => edit(i, { extra: e.target.value })} />
              <span className="text-right tabular-nums">{formatINR((Number(price) || 0) + (Number(s.extra) || 0))}</span>
              <button type="button" aria-label={`Remove ${s.name || `size ${i + 1}`}`} onClick={() => onChange(sizes.filter((_, n) => n !== i))}
                className="grid h-10 w-10 place-items-center rounded-full text-muted transition-colors hover:bg-canvas hover:text-ink"><Icon name="close" size={18} /></button>
            </Fragment>
          ))}
        </div>
      )}
      {sizes.length < MAX.sizes && <Button small tone="plain" onClick={add}>Add a size</Button>}
    </>
  );
}

function Places({ outlets, price, onChange }) {
  const edit = (id, change) => onChange(outlets.map((o) => (o.id === id ? { ...o, ...change } : o)));
  return (
    <div>
      <p className="text-[13px] text-muted">Leave a price empty to use the normal one.</p>
      <ul className="mt-1 divide-y divide-line/60">
        {outlets.map((o) => (
          <li key={o.id} className="flex min-h-16 items-center justify-between gap-4">
            <Check label={o.name} hint={o.listed ? "" : "Not sold here"} checked={o.listed} onChange={(e) => edit(o.id, { listed: e.target.checked })} />
            {o.listed && (
              <div className="w-24 shrink-0">
                <Input aria-label={`Price at ${o.name}`} inputMode="numeric" placeholder={price || "Price"} maxLength={6} value={o.price} onChange={(e) => edit(o.id, { price: e.target.value })} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Diet({ form, change, text, category }) {
  const numbers = Object.fromEntries(NUTRITION.map(([k]) => [k, form[k] === "" ? null : Number(form[k])]));
  const marks = dietOf({ ...form, ...numbers, ingredients: words(form.ingredients) }, category);
  const own = (tag) => ({ checked: form.diet.includes(tag), onChange: (e) => change({ diet: e.target.checked ? [...form.diet, tag] : form.diet.filter((t) => t !== tag) }) });
  return (
    <>
      <Field label="Ingredients" hint="With commas in between."><Textarea rows={2} {...text("ingredients")} /></Field>
      <Field label="Allergens"><Input placeholder="Milk, nuts" {...text("allergens")} /></Field>
      <div className="grid grid-cols-2 gap-4">
        {NUTRITION.map(([key, label]) => <Field key={key} label={label}><Input inputMode="numeric" maxLength={5} {...text(key)} /></Field>)}
      </div>
      <div className="flex flex-wrap gap-x-8"><Check label="Fine for vrat" {...own("vrat")} /><Check label="Halal" {...own("halal-safe")} /></div>
      <p className="text-[13px] text-muted">
        {marks.length ? `Guests will see: ${marks.map((t) => DIET_META[t]?.label || t).join(", ")}.` : "Add the ingredients, and we work out if it is vegan, Jain or eggless."}
      </p>
    </>
  );
}

// Adds an item or changes one. What an owner sets every time is in sight, the rest is folded away.
export default function ItemEditor({ id, categoryId, branchId, categories, outlets, ai, onClose, onSaved }) {
  const isNew = id === "new";
  const found = useApi(isNew ? null : `/api/items/${encodeURIComponent(id)}`);
  const [start, setStart] = useState(() => (isNew ? blank(categoryId, outlets) : null));
  const [form, setForm] = useState(start);
  const [stale, setStale] = useState(false);
  const [ask, setAsk] = useState(null);
  const act = useAction();
  useEffect(() => { if (found.data) { const now = typed(found.data); setStart(now); setForm(now); setStale(false); } }, [found.data]);

  const change = (patch) => setForm((f) => ({ ...f, ...patch }));
  const text = (key) => ({ value: form[key], onChange: (e) => change({ [key]: e.target.value }) });
  const tick = (key) => ({ checked: form[key], onChange: (e) => change({ [key]: e.target.checked }) });
  const ordered = found.data?.ordered;
  const fresh = form && (form.categoryId === "new" || !categories.length);
  const category = fresh ? form.newCategory : categories.find((c) => c.id === form?.categoryId)?.label || "";

  const leave = () => {
    if (act.busy) return;
    if (JSON.stringify(form) === JSON.stringify(start)) onClose();
    else setAsk({ title: "Leave without saving?", text: "Your changes to this item will be lost.", yes: "Leave", tone: "danger", work: async () => {}, after: onClose });
  };
  const save = (e) => {
    e.preventDefault();
    act.run(async () => {
      const body = { ...form, newCategory: fresh ? form.newCategory : "", ...(isNew ? {} : { rev: found.data.rev, stockSeen: found.data.form.stockQty }) };
      try { await send(isNew ? "/api/items" : `/api/items/${encodeURIComponent(id)}`, { method: isNew ? "POST" : "PUT", body }); }
      catch (problem) { setStale(problem.data?.code === "STALE"); throw problem; }
      onSaved(!form.live ? "Saved. Guests can't see this item." : isNew ? `${form.name.trim()} is on your menu.` : "Saved.");
    });
  };
  const remove = () => setAsk({
    title: `Delete ${start.name}?`, text: "It disappears from your menu for good.", yes: "Delete", tone: "danger",
    work: () => send(`/api/items/${encodeURIComponent(id)}`, { method: "DELETE" }), after: () => onSaved(`${start.name} is deleted.`),
  });

  const footer = form && (
    <>
      {act.error && <Problem error={act.error} className="w-full" />}
      <Button tone="plain" onClick={leave}>Cancel</Button>
      {stale ? <Button onClick={() => { act.setError(""); found.reload(); }}>Load the latest</Button>
        : <Button type="submit" form="item-form" busy={act.busy} busyText="Saving…">{isNew ? "Add item" : "Save"}</Button>}
    </>
  );
  return <>
    <Panel open onClose={leave} title={isNew ? "New item" : start?.name || "Item"} note={start && !start.live ? "Guests can't see this item." : undefined} footer={footer}>
      {!form ? <Loaded of={found}>{() => null}</Loaded> : (
        <form id="item-form" onSubmit={save} className="space-y-5">
          <Picture form={form} change={change} category={category} />
          <Field label="Name"><Input required maxLength={MAX.name} {...text("name")} /></Field>
          {categories.length > 0 && (
            <Field label="Category">
              <Select required {...text("categoryId")}>
                <option value="" disabled>Choose one</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                <option value="new">New category…</option>
              </Select>
            </Field>
          )}
          {fresh && <Field label={categories.length ? "Name of the new category" : "Category"}><Input required placeholder="Hot coffee" maxLength={MAX.category} {...text("newCategory")} /></Field>}
          <Field label="Price (₹)"><Input required inputMode="numeric" maxLength={6} {...text("price")} /></Field>
          <Description form={form} change={change} category={category} ai={ai} />
          {form.type === "food" && <Check label="Vegetarian" {...tick("veg")} />}

          <div className="divide-y divide-line/60 border-y border-line/60">
            <More label="Sizes"><Sizes sizes={form.sizes} price={form.price} onChange={(sizes) => change({ sizes })} /></More>
            {(form.outlets.length > 1 || form.outlets.some((o) => !o.listed || o.price)) && (
              <More label="Outlets" open={!!branchId}><Places outlets={form.outlets} price={form.price} onChange={(places) => change({ outlets: places })} /></More>
            )}
            {form.type === "food" && <More label="Ingredients and diet"><Diet form={form} change={change} text={text} category={category} /></More>}
            <More>
              <Check label="On the menu" hint={ordered ? "Switch this off to stop selling it. Past orders keep it." : "Guests can see and order it."} {...tick("live")} />
              <Check label="Signature item" hint="Guests see it among your favourites." {...tick("signature")} />
              <Field label="Kind"><Select {...text("type")}><option value="food">Food or drink</option><option value="merch">Shop item, like beans or mugs</option></Select></Field>
              {form.type === "merch"
                ? <Field label="Pieces in stock" hint="Leave it empty if you don't count them."><Input inputMode="numeric" maxLength={6} {...text("stockQty")} /></Field>
                : <Field label="Minutes to make" hint="Guests get their waiting time from this."><Input inputMode="numeric" placeholder="8" maxLength={3} {...text("prepMins")} /></Field>}
              <Field label="Search words" hint="With commas in between, like iced, strong."><Input {...text("tags")} /></Field>
              <Field label="Origin"><Input placeholder="Chikmagalur, Karnataka" maxLength={MAX.line} {...text("origin")} /></Field>
              <Field label="Tip for guests"><Input placeholder="Best with oat milk" maxLength={MAX.line} {...text("aiTip")} /></Field>
              {!isNew && !ordered && <Button tone="danger" onClick={remove}>Delete item</Button>}
            </More>
          </div>
        </form>
      )}
    </Panel>
    <Confirm ask={ask} onDone={(yes) => { setAsk(null); if (yes) ask.after(); }} />
  </>;
}
