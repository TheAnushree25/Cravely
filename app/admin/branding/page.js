"use client";

import { useState } from "react";
import { useApi } from "@/components/console/api";
import { Card, Field, Input, Loaded, More, PageHead, Select, Tabs, useNote } from "@/components/console/kit";
import { EmptyMenu, Hero, ItemCard, Logo, ReceiptFooter } from "@/components/diner/ThemeSlots";
import { hexToChannels, tintOf, useBrand } from "@/components/Providers";
import { checkColour, FONTS, fontFamily, SLOTS } from "@/modules/branding/variants";
import { formatPaise } from "@/modules/shared/money";
import { SaveBar, useForm } from "../settings/form";

const VIEWS = [{ id: "menu", label: "Menu" }, { id: "receipt", label: "Receipt" }, { id: "empty", label: "No items" }];
const SHOWN_IN = { hero: "menu", itemCard: "menu", receiptFooter: "receipt", emptyMenu: "empty" };
const read = ({ name, brandHex, darkHex, font, logo, theme }) => ({ name, brandHex, darkHex, font, logo, theme });
const isColour = (value) => /^#[0-9a-f]{6}$/i.test(value);

// The browser's own picker, next to the same colour as text to type or paste.
const ColourInput = ({ value, onChange, ...rest }) => (
  <div className="flex items-center gap-2">
    <input type="color" aria-label="Pick a colour" value={isColour(value) ? value : "#000000"} onChange={onChange} className="h-11 w-14 shrink-0 cursor-pointer rounded-xl border border-line bg-white p-1" />
    <Input {...rest} value={value} onChange={onChange} required maxLength={7} spellCheck={false} autoComplete="off" />
  </div>
);

// A phone with the café's own items in it, made of the same pieces guests get and wearing
// the colours of the form. Nobody can press anything in there.
function Phone({ brand, view, items }) {
  const main = hexToChannels(brand.brandHex);
  const look = { "--brand": main, "--brand-dark": hexToChannels(brand.darkHex), "--brand-tint": tintOf(main.split(" ").map(Number)).join(" "), fontFamily: fontFamily(brand.font) };
  const add = <span className="inline-flex min-h-11 items-center rounded-xl border border-brand bg-brand-tint px-5 text-sm font-bold text-brand-dark">Add</span>;
  return (
    <div className="mx-auto w-full max-w-[390px] rounded-[2.9rem] bg-ink p-3 shadow-pop">
      <div inert style={look} className="brand-look h-[clamp(480px,calc(100dvh-11rem),700px)] overflow-hidden rounded-[2.2rem] bg-[#fefdf6] text-ink">
        <div className="flex items-center gap-3 border-b border-line/70 px-5 pb-3 pt-5"><Logo brand={brand} /><span className="truncate text-sm font-semibold">{brand.storeName || brand.name}</span></div>
        <div className="px-5 pt-5">
          {view === "menu" && <>
            <Hero brand={brand} photo={items.find((i) => i.img)?.img} line="What would you like today?" />
            {items.length ? <div className="mt-2">{items.map((i) => <ItemCard key={i.id} brand={brand} item={i} price={formatPaise(i.price * 100)} action={add} />)}</div>
              : <p className="py-10 text-center text-sm text-muted">Your items show up here once they are on the menu.</p>}
          </>}
          {view === "receipt" && <>
            <h2 className="text-[26px] font-medium leading-tight">Receipt</h2>
            <ul className="mt-4 space-y-2.5 text-sm">{items.map((i) => <li key={i.id} className="flex justify-between gap-4"><span>{i.name}</span><span className="tabular-nums">{formatPaise(i.price * 100)}</span></li>)}</ul>
            <p className="mt-4 flex justify-between border-t border-line/70 pt-4 text-sm font-bold"><span>Total</span><span className="tabular-nums">{formatPaise(items.reduce((sum, i) => sum + i.price * 100, 0))}</span></p>
            <ReceiptFooter brand={brand} />
          </>}
          {view === "empty" && <EmptyMenu brand={brand} />}
        </div>
      </div>
    </div>
  );
}

function Branding({ data, onSaved, onLatest }) {
  const f = useForm(data, read, { url: "/api/brand", onSaved });
  const { form, change } = f;
  const menu = useApi("/api/menu");
  const [view, setView] = useState("menu");
  const [missing, setMissing] = useState("");
  const items = (menu.data?.items || []).filter((i) => i.type !== "merch").slice(0, 4);
  const colour = (key, label, hint) => {
    const checked = checkColour(form[key]);
    return <Field label={label} hint={hint} error={checked.ok ? undefined : checked.error}><ColourInput {...f.text(key)} /></Field>;
  };
  // A half-typed colour leaves the phone in the saved one.
  const shown = { ...data, ...form, brandHex: isColour(form.brandHex) ? form.brandHex : data.brandHex, darkHex: isColour(form.darkHex) ? form.darkHex : data.darkHex };
  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
      <form onSubmit={f.submit} className="min-w-0">
        <Card>
          <div className="space-y-5">
            <Field label="Brand name" hint="Guests see it when they sign in and on table cards."><Input {...f.text("name")} required maxLength={60} /></Field>
            {colour("brandHex", "Main colour", "Buttons and the top of the menu")}
            {colour("darkHex", "Dark colour", "Links and small headings")}
            <Field label="Logo" hint="The web address of a picture. Without one we show the first letter of your name."
              error={form.logo && missing === form.logo ? "We can't show this picture. Check the address." : undefined}>
              <Input {...f.text("logo")} maxLength={300} inputMode="url" autoComplete="off" placeholder="https://" />
            </Field>
            {form.logo && <img key={form.logo} src={form.logo} alt="" hidden onError={() => setMissing(form.logo)} onLoad={() => setMissing("")} />}
            <More label="Font and layout">
              <Field label="Font"><Select {...f.text("font")}>{Object.entries(FONTS).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}</Select></Field>
              {Object.entries(SLOTS).map(([slot, { label, looks }]) => (
                <Field key={slot} label={label}>
                  <Select value={form.theme[slot]} onChange={(e) => { change({ theme: { ...form.theme, [slot]: e.target.value } }); setView(SHOWN_IN[slot]); }}>
                    {Object.entries(looks).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </Select>
                </Field>
              ))}
            </More>
          </div>
        </Card>
        <SaveBar form={f} onLatest={onLatest} />
      </form>
      <section aria-label="Preview" className="lg:sticky lg:top-6 lg:self-start">
        <div className="mb-5 flex justify-center"><Tabs label="Preview" items={VIEWS} value={view} onChange={setView} /></div>
        <Phone brand={shown} view={view} items={items} />
      </section>
    </div>
  );
}

export default function BrandingPage() {
  const { brand, setBrand } = useBrand();
  const saved = useApi("/api/brand");
  const [note, say] = useNote();
  // The console itself wears the café's name and colours, so it changes along.
  const onSaved = (next) => { saved.setData(next); setBrand({ ...brand, ...next }); say("Branding saved"); };
  return (
    <>
      <PageHead title="Branding" note="How your menu and receipts look to guests." />
      <Loaded of={saved}>{(data) => <Branding data={data} onSaved={onSaved} onLatest={saved.reload} />}</Loaded>
      {note}
    </>
  );
}
