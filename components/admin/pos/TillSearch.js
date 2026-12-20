"use client";

import { useMemo, useState } from "react";
import { Button, Empty, Input, Panel, Photo } from "@/components/console/kit";
import { formatINR } from "@/lib/menu";

function Tile({ item, count, onPick }) {
  return (
    <button type="button" disabled={!item.available} onClick={() => onPick(item)}
      className="sheet group relative flex flex-col overflow-hidden text-left transition duration-150 enabled:hover:-translate-y-0.5 enabled:active:translate-y-0 enabled:active:scale-[.985] disabled:opacity-45">
      <Photo src={item.img} className="aspect-[4/3] w-full" />
      <span className="flex flex-1 flex-col justify-between gap-1 px-3.5 pb-3 pt-2.5">
        <span className="line-clamp-2 text-sm font-semibold leading-snug">{item.name}</span>
        <span className="text-sm tabular-nums text-muted">{item.available ? <>{item.sizes.length > 1 && "from "}{formatINR(item.price)}</> : "Sold out"}</span>
      </span>
      {count > 0 && <span className="absolute right-2.5 top-2.5 grid h-7 min-w-7 place-items-center rounded-full bg-brand px-2 text-sm font-bold text-white shadow-pop">{count}</span>}
    </button>
  );
}

const chip = (on) => `min-h-11 rounded-full px-4 text-sm font-semibold transition-colors ${on ? "bg-brand-tint text-brand-dark ring-2 ring-inset ring-brand" : "bg-canvas text-ink/80 hover:bg-line/50"}`;

function Options({ item, milks, onAdd, onClose }) {
  const [size, setSize] = useState("");
  const [milk, setMilk] = useState("");
  const chosen = item?.sizes.find((s) => s.name === size) || item?.sizes[0];
  const extra = milks.find((m) => m.name === milk)?.price || 0;
  const price = (chosen?.price ?? item?.price ?? 0) + extra;
  const close = () => { setSize(""); setMilk(""); onClose(); };
  return (
    <Panel small open={!!item} onClose={close} title={item?.name || ""}
      footer={<Button className="w-full !min-h-12" onClick={() => { onAdd(item, { size: chosen?.name || "Regular", milk, unit: price }); close(); }}>Add for {formatINR(price)}</Button>}>
      {item?.sizes.length > 1 && <fieldset><legend className="mb-2 text-sm font-semibold">Size</legend><div className="flex flex-wrap gap-2">{item.sizes.map((s) => <button key={s.name} type="button" aria-pressed={chosen.name === s.name} onClick={() => setSize(s.name)} className={chip(chosen.name === s.name)}>{s.name} <span className="tabular-nums opacity-70">{formatINR(s.price)}</span></button>)}</div></fieldset>}
      {item?.milk && <fieldset className="mt-5"><legend className="mb-2 text-sm font-semibold">Milk</legend><div className="flex flex-wrap gap-2">{[{ name: "", price: 0 }, ...milks].map((m) => <button key={m.name} type="button" aria-pressed={milk === m.name} onClick={() => setMilk(m.name)} className={chip(milk === m.name)}>{m.name || "As it comes"}{m.price > 0 && <span className="tabular-nums opacity-70"> +{formatINR(m.price)}</span>}</button>)}</div></fieldset>}
    </Panel>
  );
}

// The menu as buttons. Searching or picking a category never touches the bill.
export default function TillSearch({ menu, counts, onAdd }) {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [asking, setAsking] = useState(null);
  const shown = useMemo(() => {
    const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return menu.items.filter((i) => (words.length ? words.every((w) => i.name.toLowerCase().includes(w)) : !category || i.categoryId === category));
  }, [menu, q, category]);
  const pick = (item) => (item.sizes.length > 1 || item.milk ? setAsking(item) : onAdd(item, { size: item.sizes[0]?.name || "Regular", milk: "", unit: item.price }));

  return (
    <section aria-label="Menu" className="min-w-0">
      <Input type="search" aria-label="Find an item" placeholder="Find an item" value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && shown.length === 1 && shown[0].available) { pick(shown[0]); setQ(""); } }} className="!min-h-12 !rounded-2xl text-base" />
      <div className="no-scrollbar -mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1">
        {[{ id: "", label: "Everything" }, ...menu.categories].map((c) => {
          const on = !q && category === c.id;
          return <button key={c.id} type="button" aria-pressed={on} onClick={() => { setQ(""); setCategory(c.id); }} className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${on ? "bg-ink text-white" : "bg-white text-ink/75 shadow-[0_0_0_1px_rgb(74_14_31/.07)] hover:text-ink"}`}>{c.label}</button>;
        })}
      </div>
      {shown.length
        ? <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{shown.map((i) => <Tile key={i.id} item={i} count={counts[i.id] || 0} onPick={pick} />)}</div>
        : <div className="sheet mt-4"><Empty title="Nothing with that name" action={<Button tone="plain" onClick={() => { setQ(""); setCategory(""); }}>Show everything</Button>} /></div>}
      <Options item={asking} milks={menu.milks} onAdd={onAdd} onClose={() => setAsking(null)} />
    </section>
  );
}
