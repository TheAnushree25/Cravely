"use client";

import { useMemo, useState } from "react";
import { Button, Empty, Photo } from "@/components/console/kit";
import Icon from "@/components/console/Icon";
import { formatINR } from "@/lib/menu";

// A round choice on an item card, chosen when it has a chocolate ring.
const choice = (on) => `inline-flex h-9 min-w-9 items-center justify-center whitespace-nowrap rounded-full px-2.5 text-[12.5px] font-medium transition-colors duration-150 ${on
  ? "bg-brand-tint text-brand-dark ring-[1.5px] ring-inset ring-brand"
  : "bg-white text-ink/75 ring-1 ring-inset ring-line hover:text-ink hover:ring-ink/25"}`;

// S, M and L when the first letters tell the sizes apart, else the whole names.
const shortNames = (sizes) => {
  const firsts = sizes.map((s) => [...s.name.trim()][0]?.toUpperCase() || "?");
  return new Set(firsts).size === sizes.length ? firsts : sizes.map((s) => s.name);
};

const plain = (item) => ({ size: item.sizes[0]?.name || "Regular", milk: "", unit: item.sizes[0]?.price ?? item.price });

// One item: its picture, words and price, its choices, and the button that puts it on the bill.
// The choices go back to the usual ones after each add, so the next guest starts clean.
function ItemCard({ item, count, milks, onAdd }) {
  const [size, setSize] = useState("");
  const [milk, setMilk] = useState("");
  const chosen = item.sizes.find((s) => s.name === size) || item.sizes[0];
  const unit = (chosen?.price ?? item.price) + (milks.find((m) => m.name === milk)?.price || 0);
  const names = item.sizes.length > 1 ? shortNames(item.sizes) : [];
  const add = () => { onAdd(item, { size: chosen?.name || "Regular", milk, unit }); setSize(""); setMilk(""); };
  return (
    <article className={`sheet flex flex-col p-4 transition-opacity ${item.available ? "" : "opacity-55"}`}>
      <div className="flex gap-4">
        <div className="relative shrink-0">
          <Photo src={item.img} className="h-[92px] w-[92px] rounded-2xl" />
          {count > 0 && <span className="absolute -right-1.5 -top-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-brand px-1.5 text-xs font-semibold text-white ring-2 ring-white" aria-label={`${count} on the bill`}>{count}</span>}
        </div>
        <div className="min-w-0 flex-1 pt-0.5">
          <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug">{item.name}</h3>
          {item.desc && <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-muted">{item.desc}</p>}
          <p className="mt-1.5 text-[15px] font-semibold tabular-nums">{item.available ? formatINR(unit) : "Sold out"}</p>
        </div>
      </div>
      {item.available && (names.length > 0 || item.milk) && (
        <div className="mt-4 space-y-3">
          {names.length > 0 && (
            <fieldset>
              <legend className="mb-2 text-[13px] font-medium">Size</legend>
              <div className="flex flex-wrap gap-2">
                {item.sizes.map((s, n) => <button key={s.name} type="button" aria-pressed={chosen.name === s.name} aria-label={`${s.name}, ${formatINR(s.price)}`} title={`${s.name} · ${formatINR(s.price)}`} onClick={() => setSize(s.name)} className={choice(chosen.name === s.name)}>{names[n]}</button>)}
              </div>
            </fieldset>
          )}
          {item.milk && (
            <fieldset>
              <legend className="mb-2 text-[13px] font-medium">Milk</legend>
              <div className="flex flex-wrap gap-1.5">
                {[{ name: "", price: 0 }, ...milks].map((m) => (
                  <button key={m.name} type="button" aria-pressed={milk === m.name} aria-label={m.name ? `${m.name}${m.price ? `, ${formatINR(m.price)} more` : ""}` : "Milk as it comes"} onClick={() => setMilk(m.name)} className={choice(milk === m.name)}>
                    {m.name ? m.name.replace(/ milk$/i, "") : "As is"}{m.price > 0 && <span className="ml-1 tabular-nums opacity-65">+{m.price}</span>}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
        </div>
      )}
      <Button className="mt-4 w-full" disabled={!item.available} onClick={add}>{item.available ? "Add to bill" : "Sold out"}</Button>
    </article>
  );
}

// The menu's categories as tiles, each with the picture of its first item.
function Categories({ menu, value, onChange }) {
  const pictures = useMemo(() => {
    const first = {};
    for (const i of menu.items) if (i.img && !first[i.categoryId]) first[i.categoryId] = i.img;
    return first;
  }, [menu]);
  return (
    <div role="group" aria-label="Categories" className="no-scrollbar -mx-1 mt-4 flex gap-3 overflow-x-auto px-1 pb-2 pt-1">
      {[{ id: "", label: "All" }, ...menu.categories].map((c) => {
        const on = value === c.id;
        return (
          <button key={c.id} type="button" aria-pressed={on} title={c.label} onClick={() => onChange(c.id)}
            className={`flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-2xl px-2 pb-2.5 pt-3 text-[12.5px] font-medium transition duration-150 ${on ? "bg-brand-tint text-brand-dark ring-[1.5px] ring-inset ring-brand" : "shadow-soft bg-white text-ink/75 hover:-translate-y-0.5 hover:text-ink"}`}>
            {c.id ? <Photo src={pictures[c.id]} className="h-11 w-11 rounded-xl" /> : <span aria-hidden className="grid h-11 w-11 place-items-center rounded-xl bg-accent text-brand"><Icon name="grid" size={20} /></span>}
            <span className="w-full truncate text-center">{c.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// The menu as cards. Searching or picking a category never touches the bill.
export default function TillSearch({ menu, counts, onAdd }) {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const labels = useMemo(() => Object.fromEntries(menu.categories.map((c) => [c.id, c.label.toLowerCase()])), [menu]);
  const query = q.toLowerCase().trim();
  const shown = useMemo(() => {
    const words = query.split(/\s+/).filter(Boolean);
    return menu.items.filter((i) => (words.length
      ? words.every((w) => i.name.toLowerCase().includes(w) || labels[i.categoryId]?.includes(w))
      : !category || i.categoryId === category));
  }, [menu, labels, query, category]);
  const title = query ? `Results for “${q.trim()}”` : category ? `${menu.categories.find((c) => c.id === category)?.label} menu` : "Full menu";

  return (
    <section aria-label="Menu" className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl">Choose category</h2>
        <label className="shadow-soft flex h-11 w-full items-center gap-2 rounded-xl bg-white pl-4 pr-3 focus-within:ring-2 focus-within:ring-brand/30 sm:w-[300px]">
          <span className="sr-only">Find an item or category</span>
          <input type="search" placeholder="Search category or menu…" value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && shown.length === 1 && shown[0].available) { onAdd(shown[0], plain(shown[0])); setQ(""); } }}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none [&::-webkit-search-cancel-button]:hidden" />
          <Icon name="search" size={18} className="text-ink/60" />
        </label>
      </div>
      <Categories menu={menu} value={query ? null : category} onChange={(id) => { setQ(""); setCategory(id); }} />
      <div className="mt-5 flex items-baseline justify-between gap-3">
        <h2 className="text-xl">{title}</h2>
        <p className="shrink-0 text-[13px] text-muted">{shown.length} {shown.length === 1 ? "item" : "items"}</p>
      </div>
      {shown.length
        ? <div className="mt-4 grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">{shown.map((i) => <ItemCard key={i.id} item={i} count={counts[i.id] || 0} milks={menu.milks} onAdd={onAdd} />)}</div>
        : <div className="sheet mt-4"><Empty title="Nothing with that name" action={<Button tone="plain" onClick={() => { setQ(""); setCategory(""); }}>Show everything</Button>} /></div>}
    </section>
  );
}
