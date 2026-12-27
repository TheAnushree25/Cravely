"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import AppShell from "@/components/AppShell";
import { queryString } from "@/components/console/api";
import Icon from "@/components/console/Icon";
import { Button, Empty } from "@/components/console/kit";
import { EmptyMenu, Hero, ItemCard } from "@/components/diner/ThemeSlots";
import Showcase from "@/components/diner/menu/Showcase";
import Header from "@/components/Header";
import { AddButton, PhotoCard, priceText, VegMark } from "@/components/ProductCard";
import { DIET_FILTERS, DIET_META, matchesSearch } from "@/lib/foodIntel";
import { themeOf } from "@/modules/branding/variants";

const chip = "min-h-11 shrink-0 rounded-full px-4 text-[15px] font-semibold transition-colors duration-150";
const chipOf = (on) => `${chip} ${on ? "bg-ink text-white" : "bg-ink/[.05] hover:bg-ink/10"}`;
const heading = "text-2xl font-medium";

const Dish = ({ brand, item }) => {
  const off = !item.available && !item.paused;
  return (
    <ItemCard brand={brand} item={item} href={`/item/${item.id}`} action={item.available && <AddButton item={item} />}
      price={<span className="text-[15px] font-normal tabular-nums">{off ? <span className="text-muted">Sold out{item.back && `. ${item.back}`}</span> : priceText(item)}</span>}>
      <p className="mt-1.5 text-[13px] text-muted"><VegMark veg={item.veg} /></p>
    </ItemCard>
  );
};

function Banner({ banner: { imageUrl, title, subtitle, link } }) {
  const inside = (
    <>
      <img src={imageUrl} alt={title || ""} className="aspect-[2/1] w-full rounded-3xl bg-ink/[.05] object-cover" />
      {title && <span className="mt-3 block text-[15px] font-semibold">{title}</span>}
      {subtitle && <span className="block text-sm text-muted">{subtitle}</span>}
    </>
  );
  const place = "block w-[86%] shrink-0 snap-start only:w-full";
  if (!link) return <div className={place}>{inside}</div>;
  return link.startsWith("/") ? <Link href={link} className={place}>{inside}</Link> : <a href={link} target="_blank" rel="noreferrer" className={place}>{inside}</a>;
}

const Rail = ({ children }) => <div className="no-scrollbar -mx-5 mt-4 flex snap-x scroll-px-5 gap-4 overflow-x-auto px-5">{children}</div>;

export default function MenuView({ brand, categories, items, banners, closed }) {
  // What is shown is part of the address, so a link keeps it and so does coming back.
  const params = useSearchParams();
  // `view` is "list" for the whole menu at once; otherwise it opens one item at a time.
  const [shown, setShown] = useState({ cat: params.get("cat") || "", diet: params.get("diet") || "", q: params.get("q") || "", view: params.get("view") === "list" ? "list" : "" });
  function show(change) {
    const next = { ...shown, ...change };
    setShown(next);
    window.history.replaceState(null, "", window.location.pathname + queryString(next));
  }
  const { q } = shown;
  const cat = categories.some((c) => c.id === shown.cat) ? shown.cat : "";
  const diets = DIET_FILTERS.filter((d) => items.some((i) => i.diet?.includes(d)));
  const diet = diets.includes(shown.diet) ? shown.diet : "";
  const narrowed = cat || diet || q.trim();

  const found = useMemo(() => items.filter((i) => (!cat || i.category === cat) && (!diet || i.diet.includes(diet)) && matchesSearch(i, q)), [items, cat, diet, q]);
  const groups = useMemo(() => categories.map((c) => ({ ...c, items: found.filter((i) => i.category === c.id) })).filter((c) => c.items.length), [categories, found]);
  const inOrder = useMemo(() => groups.flatMap((c) => c.items), [groups]);
  const signatures = items.filter((i) => i.signature && i.img && (i.available || i.paused));
  const look = themeOf(brand.theme).itemCard;

  if (!shown.view && items.length > 0) {
    return (
      <AppShell fill>
        <Showcase brand={brand} items={inOrder} closed={closed} q={q} cat={cat} diet={diet} diets={diets}
          categories={categories.filter((c) => items.some((i) => i.category === c.id))} onShow={show} />
      </AppShell>
    );
  }
  return (
    <AppShell>
      <Header brand={brand} search={q} onSearch={(text) => show({ q: text })}
        extra={items.length > 0 && (
          <button type="button" onClick={() => show({ view: "" })} aria-label="See the menu one item at a time"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-ink/[.05] px-4 text-sm font-semibold transition-colors duration-150 hover:bg-ink/10">
            <Icon name="picture" size={18} />Swipe
          </button>
        )} />
      <main className="px-5 pb-12 pt-5">
        {!narrowed && (
          <Hero brand={brand} photo={signatures[0]?.img || items.find((i) => i.img)?.img} line="What would you like today?">
            {brand.aiAssistant && items.length > 0 && <Link href="/ai" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">Help me choose</Link>}
          </Hero>
        )}
        {closed && <p role="status" className="mt-5 rounded-3xl bg-accent-tint px-5 py-4 text-[15px]">{closed} You can still look around.</p>}
        {!items.length ? <EmptyMenu brand={brand} /> : <>
          <div role="group" aria-label="Show" className="no-scrollbar -mx-5 mt-5 flex gap-2 overflow-x-auto px-5">
            {diets.length > 0 && (
              <select aria-label="Diet" value={diet} onChange={(e) => show({ diet: e.target.value })} className={`${chipOf(diet)} w-auto pr-2`}>
                <option value="">Any diet</option>
                {diets.map((d) => <option key={d} value={d}>{DIET_META[d].label}</option>)}
              </select>
            )}
            {[{ id: "", label: "All" }, ...categories.filter((c) => items.some((i) => i.category === c.id))].map((c) => (
              <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => show({ cat: c.id })} className={chipOf(cat === c.id)}>{c.label}</button>
            ))}
          </div>
          {diet && <p className="mt-4 text-sm text-muted">These are marked {DIET_META[diet].label.toLowerCase()} by the café. For allergies, please ask the team.</p>}

          {!narrowed && banners.length > 0 && <Rail>{banners.map((b) => <Banner key={b.id} banner={b} />)}</Rail>}
          {!narrowed && look === "row" && signatures.length > 1 && (
            <section aria-labelledby="signatures" className="mt-10">
              <h2 id="signatures" className={heading}>Signatures</h2>
              <Rail>{signatures.slice(0, 8).map((i) => <PhotoCard key={i.id} item={i} href={`/item/${i.id}`} className="w-[58%] shrink-0 snap-start" />)}</Rail>
            </section>
          )}
          {groups.map((c) => (
            <section key={c.id} aria-labelledby={c.id} className="mt-10">
              <h2 id={c.id} className={heading}>{c.label}</h2>
              <div className="mt-1">{c.items.map((i) => <Dish key={i.id} brand={brand} item={i} />)}</div>
            </section>
          ))}
          <p role="status" className="sr-only">{narrowed && `${found.length} ${found.length === 1 ? "item" : "items"}`}</p>
          {!groups.length && <Empty title="Nothing here matches" action={<Button onClick={() => show({ cat: "", diet: "", q: "" })}>Show the whole menu</Button>} />}
        </>}
      </main>
    </AppShell>
  );
}
