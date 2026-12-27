"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/console/Icon";
import { Photo } from "@/components/console/kit";
import { Logo } from "@/components/diner/ThemeSlots";
import { VegMark } from "@/components/ProductCard";
import { useCart } from "@/components/Providers";
import { DIET_META, takesMilk } from "@/lib/foodIntel";
import { formatINR } from "@/lib/menu";

// The menu one item at a time, shot like a film: the photo in the middle lights the room with its
// own colours, the ones beside it turn away into the dark, the category stands large behind them,
// and a small white card says what it is, what it costs and puts it in the bag. Swipe, drag, the
// arrow keys or the arrows (with a mouse) move along; the list is one tap away. The look and the
// motion are in app/globals.css (.showcase…); the decorative motion rests when the phone asks for less.

const glass = "bg-white/[.13] text-white ring-1 ring-inset ring-white/[.14] transition-colors duration-200 hover:bg-white/25";
const round = `grid h-11 w-11 shrink-0 place-items-center rounded-full ${glass}`;
const arrow = `showcase-arrow h-9 w-9 place-items-center rounded-full ${glass}`;
const chipOf = (on) => `min-h-9 shrink-0 rounded-full px-4 text-[13px] font-semibold transition-colors duration-200 ${on ? "bg-white text-brand-dark" : glass}`;
const priceOf = (item, size) => (item.sizes?.find((s) => s.name === size) ?? item.sizes?.[0])?.price ?? item.price;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const two = (n) => String(n).padStart(2, "0");
// A one-size item shows its size only when it says something ("345 ml", "6 pcs"), not "One" or "Regular".
const tells = (name) => /\d/.test(name || "");

// What this browser tab keeps: the item in the middle (coming back from its page lands on it) and
// that the row has already shown it moves.
const KEEP = "cravely:menu-at";
const HINT = "cravely:menu-hint";
const store = {
  get: (key) => { try { return sessionStorage.getItem(key); } catch { return null; } },
  set: (key, value) => { try { if (value) sessionStorage.setItem(key, value); else sessionStorage.removeItem(key); } catch { /* storage off: nothing kept */ } },
};

// "Get it": the photo lifts off the middle of the screen and drops into the bag at the bottom.
function flyToBag(from) {
  const to = document.querySelector('nav a[href^="/cart"]');
  if (!from || !to || calm()) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const ghost = from.cloneNode(true);
  Object.assign(ghost.style, { position: "fixed", left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`, margin: "0", zIndex: "80", pointerEvents: "none" });
  ghost.style.setProperty("--w", `${a.width}px`);
  ghost.style.setProperty("--h", `${a.height}px`);
  document.body.append(ghost);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const flight = ghost.animate([
    { transform: "translate(0, 0) scale(1) rotate(0deg)", opacity: 1 },
    { transform: `translate(${dx * 0.3}px, ${Math.min(dy * 0.3, 0) - 70}px) scale(.5) rotate(-8deg)`, opacity: 1, offset: 0.42 },
    { transform: `translate(${dx}px, ${dy}px) scale(.05) rotate(12deg)`, opacity: 0.2 },
  ], { duration: 820, easing: "cubic-bezier(.5, 0, .2, 1)" });
  flight.onfinish = () => {
    ghost.remove();
    to.animate([{ transform: "scale(1)" }, { transform: "scale(1.28)" }, { transform: "scale(1)" }], { duration: 420, easing: "cubic-bezier(.3, 1.5, .5, 1)" });
  };
  flight.oncancel = () => ghost.remove();
}

// Where this phone orders for: its table, or the outlet it picks up from.
function Place() {
  const { table, branch } = useCart();
  if (table?.label) {
    return <Link href="/table" className="inline-flex min-h-7 items-center text-[12.5px] font-medium text-white/80 underline-offset-4 hover:underline">Table {table.label}{table.accepting === false ? " · browsing only" : ""}</Link>;
  }
  return branch ? <p className="flex min-h-7 items-center text-[12.5px] font-medium text-white/75">Pickup · {branch}</p> : null;
}

// The light behind everything: the photos next to the middle, each shrunk to a few pixels and
// spread over the room, so the screen takes the colours of the item in front and fades between them.
function Glow({ items, at }) {
  return (
    <div className="showcase-glow">
      {items.slice(Math.max(0, at - 1), at + 2).map((item) => <GlowOf key={item.id} src={item.img} on={item.id === items[at].id} />)}
    </div>
  );
}

function GlowOf({ src, on }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !src) return undefined;
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      const pen = canvas.getContext("2d");
      if (!pen) return;
      pen.imageSmoothingQuality = "high";
      pen.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.setAttribute("data-ready", "");
    };
    image.src = src;
    return () => { image.onload = null; };
  }, [src]);
  return <canvas ref={ref} width={16} height={20} data-on={on ? "" : undefined} />;
}

// The category, large and faint behind the photos; it sets itself letter by letter when it changes.
function Title({ text }) {
  return (
    <p aria-hidden className="showcase-title" style={{ "--len": Math.max(4, text.length) }}>
      {[...text].map((letter, i) => <span key={i} style={{ "--i": i }}>{letter === " " ? "\u00a0" : letter}</span>)}
    </p>
  );
}

// Where in the menu this is, like a film's counter: 03 ──●── 10.
function Reel({ at, count }) {
  if (count < 2) return null;
  return (
    <div aria-hidden className="showcase-reel">
      <span>{two(at + 1)}</span>
      <span className="showcase-track"><span style={{ "--p": at / (count - 1), "--tw": `max(6px, ${100 / count}%)` }} /></span>
      <span>{two(count)}</span>
    </div>
  );
}

// The photos in a row that snaps to the middle. Each is drawn from how far it is from the middle
// (--d, and --a without the sign): full size and sharp there; smaller, turned and dimmer beside it;
// gone further out. data-centre marks the one in the middle, data-near the ones worth a layer.
function Strip({ items, onIndex, strip }) {
  const box = useRef(null);
  const tell = useRef(onIndex);
  const at = useRef(0);
  const before = useRef(null);
  useEffect(() => { tell.current = onIndex; });

  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const stage = el.parentElement;
    let frame = 0, centres = [], width = 1, touched = false;
    const measure = () => {
      // The photo takes the room there is (with a little air above it), but never so much of the
      // width that the ones beside it have nowhere to show.
      // On a short screen the arch widens towards a square, so the photo stays big.
      const col = el.clientWidth;
      const room = Math.max(110, Math.min(380, el.clientHeight - 54));
      const ratio = 0.8 + 0.2 * Math.max(0, Math.min(1, (260 - room) / 100));
      const w = Math.round(Math.min(room * ratio, col * 0.64));
      const sizes = { "--w": `${w}px`, "--h": `${Math.round(w / ratio)}px`, "--spread": `${Math.round(col * 0.43 - w)}px` };
      for (const [name, value] of Object.entries(sizes)) if (stage.style.getPropertyValue(name) !== value) stage.style.setProperty(name, value);
      const kids = [...el.children];
      centres = kids.map((li) => li.offsetLeft + li.offsetWidth / 2);
      width = kids[0]?.offsetWidth || 1;
    };
    const paint = () => {
      frame = 0;
      const mid = el.scrollLeft + el.clientWidth / 2;
      let best = 0;
      centres.forEach((c, i) => {
        const far = (c - mid) / width;
        const d = Math.max(-1.6, Math.min(1.6, far));
        const li = el.children[i];
        li.style.setProperty("--d", d.toFixed(3));
        li.style.setProperty("--a", Math.abs(d).toFixed(3));
        li.style.zIndex = String(10 - Math.round(Math.abs(d) * 4));
        li.toggleAttribute("data-near", Math.abs(far) < 2.5);
        li.toggleAttribute("data-centre", Math.abs(far) < 0.5);
        if (Math.abs(c - mid) < Math.abs(centres[best] - mid)) best = i;
      });
      if (best !== at.current) { at.current = best; tell.current(best); }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
    const moved = () => { touched = true; schedule(); };
    measure();
    // Opening the menu: start on the item the guest left from. Another choice of items starts at the first.
    const start = before.current && before.current !== items ? 0 : Math.max(0, items.findIndex((i) => i.id === store.get(KEEP)));
    before.current = items;
    at.current = start;
    el.scrollLeft = start * width;
    paint();
    if (start) tell.current(start);
    // Once a visit, a small nudge shows the row moves, unless the guest has already moved it.
    let hint = 0, unhint = 0;
    if (items.length > 1 && !start && !store.get(HINT) && !calm()) {
      hint = setTimeout(() => {
        if (touched) return;
        store.set(HINT, "1");
        el.setAttribute("data-hint", "");
        unhint = setTimeout(() => el.removeAttribute("data-hint"), 1400);
      }, 1900);
    }
    el.addEventListener("scroll", moved, { passive: true });
    el.addEventListener("pointerdown", moved, { passive: true });
    const watch = new ResizeObserver(() => { measure(); el.scrollLeft = at.current * width; schedule(); });
    watch.observe(el);
    return () => {
      el.removeEventListener("scroll", moved);
      el.removeEventListener("pointerdown", moved);
      watch.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(hint);
      clearTimeout(unhint);
      el.removeAttribute("data-hint");
    };
  }, [items]);

  // Another photo to the middle: the arrows, the arrow keys, and a tap on one at the side.
  useEffect(() => {
    strip.current = (i) => {
      const el = box.current, w = el?.children[0]?.offsetWidth;
      if (w) el.scrollTo({ left: Math.max(0, Math.min(items.length - 1, i)) * w, behavior: calm() ? "auto" : "smooth" });
    };
  });

  return (
    <ul ref={box} aria-label="Swipe through the menu" className="showcase-strip no-scrollbar"
      onKeyDown={(e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault();
        strip.current?.(at.current + (e.key === "ArrowRight" ? 1 : -1));
      }}>
      {items.map((item, i) => (
        <li key={item.id} className="showcase-slide">
          <Link href={`/item/${item.id}`} aria-label={`More about ${item.name}`} className="showcase-photo"
            onClick={(e) => { if (i !== at.current) { e.preventDefault(); strip.current(i); } }}>
            <span className="showcase-lift"><Photo src={item.img} className="showcase-frame" /></span>
            <span aria-hidden className="showcase-ground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

// The price, its figures rolling in one after another when it changes.
function Price({ value }) {
  const text = formatINR(value);
  return (
    <p className="flex shrink-0 items-start font-semibold leading-none tabular-nums text-ink">
      <span className="sr-only">{text}</span>
      <span aria-hidden className="mr-0.5 mt-[3px] text-[13px]">₹</span>
      <span aria-hidden className="showcase-digits text-[27px] tracking-tight">
        {[...text.replace("₹", "").trim()].map((figure, i) => <span key={`${value}-${i}`} style={{ "--i": i }}>{figure}</span>)}
      </span>
    </p>
  );
}

// "Get it", then how many are in the bag with a way to change that.
function Buy({ item, size, onBuy }) {
  const { add, dec, qtyOf } = useCart();
  const qty = qtyOf(item.id);
  const pill = "ml-auto flex h-12 shrink-0 items-center rounded-full text-[14.5px] font-semibold";
  const more = () => { onBuy(); add(item, { size }); };
  if (!item.available) {
    return (
      <div className="ml-auto flex min-w-0 items-center gap-2">
        {item.back && <span className="truncate text-[12px] text-muted">{item.back}</span>}
        <p className={`${pill} bg-ink/[.06] px-5 text-muted`}>{item.paused ? "Unavailable" : "Sold out"}</p>
      </div>
    );
  }
  if (qty) {
    return (
      <div className={`${pill} showcase-pop gap-0.5 bg-ink px-1.5 text-white`}>
        <button type="button" aria-label={`Remove one ${item.name}`} onClick={() => dec(item)} className="grid h-9 w-9 place-items-center rounded-full transition-colors duration-150 hover:bg-white/15"><Icon name="minus" size={16} /></button>
        <span key={qty} aria-live="polite" className="showcase-count min-w-7 text-center tabular-nums">{qty}<span className="sr-only"> in your bag</span></span>
        <button type="button" aria-label={`Add one more ${item.name}`} onClick={more} className="grid h-9 w-9 place-items-center rounded-full transition-colors duration-150 hover:bg-white/15"><Icon name="plus" size={16} /></button>
      </div>
    );
  }
  return (
    <button type="button" onClick={more} className={`${pill} gap-2 bg-ink px-6 text-white transition-[transform,background-color] duration-150 hover:bg-ink/90 active:scale-[.96]`}>
      <Icon name="shop" size={17} />Get it
    </button>
  );
}

// The white card, kept small: what it is, its size, a line or two about it, the price and the bag
// (its category is the big word behind the photo).
// Its height never changes from item to item, so the photo above keeps its place.
function Card({ item, size, onSize, onBuy }) {
  const sizes = item.sizes || [];
  return (
    <section className="showcase-card relative mx-4 mb-3 rounded-[26px] bg-white px-5 pb-4 pt-3.5 text-ink">
      <div key={item.id} className="showcase-in">
        <div className="flex min-h-8 items-center justify-between gap-3">
          <p className="shrink-0 text-[10.5px] font-semibold uppercase tracking-[.14em] text-muted"><VegMark veg={item.veg} /></p>
          {sizes.length > 1 ? (
            <div role="radiogroup" aria-label="Size" className="no-scrollbar -my-1 flex min-w-0 gap-1 overflow-x-auto py-1">
              {sizes.map((s) => (
                <button key={s.name} type="button" role="radio" aria-checked={size === s.name} onClick={() => onSize(s.name)}
                  className={`min-h-8 shrink-0 rounded-full px-3 text-[12px] font-semibold transition-colors duration-200 ${size === s.name ? "bg-ink text-white" : "text-muted ring-1 ring-inset ring-line hover:text-ink"}`}>{s.name}</button>
              ))}
            </div>
          ) : tells(sizes[0]?.name) && (
            <span className="inline-flex min-h-8 shrink-0 items-center rounded-full px-3 text-[12px] font-semibold text-muted ring-1 ring-inset ring-line">{sizes[0].name}</span>
          )}
        </div>
        <h2 title={item.name} className={`mt-1 truncate font-serif font-semibold leading-tight ${item.name.length > 22 ? "text-[18.5px]" : "text-[21px]"}`}>{item.name}</h2>
        <p className="showcase-desc mt-1 line-clamp-2 min-h-[3em] text-[13px] leading-normal text-muted">{item.desc}</p>
      </div>
      <div className="mt-2.5 flex items-center gap-3">
        <div className="flex min-w-0 flex-col">
          <Price value={priceOf(item, size)} />
          <span className="mt-1 min-h-4 text-[11.5px] leading-4">
            {takesMilk(item) && item.available && <Link href={`/item/${item.id}`} className="font-semibold text-brand-dark underline-offset-4 hover:underline">Milk &amp; more</Link>}
          </span>
        </div>
        <Buy item={item} size={size} onBuy={onBuy} />
      </div>
    </section>
  );
}

export default function Showcase({ brand, items, categories, cat, diets, diet, q, closed, onShow }) {
  const [index, setIndex] = useState(0);
  const [list, setList] = useState(items);
  // Another choice of items starts again at the first one.
  if (list !== items) { setList(items); setIndex(0); }
  const [sizes, setSizes] = useState({});
  const [searching, setSearching] = useState(!!q);
  const strip = useRef(null);
  const root = useRef(null);
  const at = Math.min(index, Math.max(0, items.length - 1));
  const item = items[at];

  function moved(i) {
    setIndex(i);
    store.set(KEEP, i > 0 ? items[i]?.id : null);
  }

  return (
    <div ref={root} className="showcase relative isolate flex flex-1 flex-col overflow-hidden text-white">
      <div aria-hidden className="showcase-backdrop">
        {item && <Glow items={items} at={at} />}
        <span className="showcase-light" />
        <span className="showcase-grain" />
      </div>

      <header className="relative flex items-start justify-between gap-3 px-4">
        <button type="button" aria-label={searching ? "Close the search" : "Search the menu"} aria-expanded={searching}
          onClick={() => { if (searching) onShow({ q: "" }); setSearching(!searching); }} className={`${round} showcase-rise mt-3`}>
          <Icon name={searching ? "close" : "search"} size={19} />
        </button>
        <Link href="/menu" className="showcase-tab flex max-w-[236px] flex-col items-center rounded-b-[22px] bg-brand-dark px-4 pb-2.5 pt-[max(10px,env(safe-area-inset-top))] text-center">
          <Logo brand={brand} className="h-8 w-8" />
          <span className="mt-1 line-clamp-2 text-[10px] font-bold uppercase leading-snug tracking-[.16em]">{brand.name}</span>
        </Link>
        <button type="button" aria-label="See the whole menu as a list" onClick={() => onShow({ view: "list" })} style={{ "--i": 1 }} className={`${round} showcase-rise mt-3`}>
          <Icon name="list" size={19} />
        </button>
      </header>
      {/* Room kept for this line while the bag loads, so nothing below it moves. */}
      <div style={{ "--i": 2 }} className="showcase-rise flex min-h-7 justify-center px-5"><Place /></div>

      {searching && (
        <label className={`mx-5 mt-1 flex min-h-11 items-center gap-3 rounded-2xl pl-4 pr-1 ${glass} focus-within:ring-2 focus-within:ring-white/60`}>
          <Icon name="search" size={18} />
          <input type="search" autoFocus value={q} onChange={(e) => onShow({ q: e.target.value })} placeholder="Search the menu" aria-label="Search the menu" maxLength={60}
            className="min-h-10 w-full min-w-0 bg-transparent text-base text-white outline-none placeholder:text-white/70 [&::-webkit-search-cancel-button]:hidden" />
        </label>
      )}

      <div role="group" aria-label="Show" className="no-scrollbar mt-1 flex gap-2 overflow-x-auto px-5 py-1">
        {diets.length > 0 && (
          <select aria-label="Diet" value={diet} onChange={(e) => onShow({ diet: e.target.value })} style={{ "--i": 3 }} className={`${chipOf(!!diet)} showcase-rise w-auto pr-2 [&>option]:text-ink`}>
            <option value="">Any diet</option>
            {diets.map((d) => <option key={d} value={d}>{DIET_META[d].label}</option>)}
          </select>
        )}
        {[{ id: "", label: "All" }, ...categories].map((c, i) => (
          <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => onShow({ cat: c.id })} style={{ "--i": i + 4 }} className={`${chipOf(cat === c.id)} showcase-rise`}>{c.label}</button>
        ))}
      </div>
      {closed && <p role="status" className="mx-5 mt-2 rounded-2xl bg-black/20 px-4 py-2 text-[12.5px]">{closed} You can still look around.</p>}

      {item ? <>
        <div className="showcase-stage relative mt-1 min-h-[150px] flex-1">
          {item.categoryLabel && <Title key={item.categoryLabel} text={item.categoryLabel} />}
          <Strip items={items} onIndex={moved} strip={strip} />
          <button type="button" aria-label="Previous item" disabled={at === 0} onClick={() => strip.current?.(at - 1)} className={`${arrow} left-5`}><Icon name="down" size={17} className="rotate-90" /></button>
          <button type="button" aria-label="Next item" disabled={at >= items.length - 1} onClick={() => strip.current?.(at + 1)} className={`${arrow} right-5`}><Icon name="down" size={17} className="-rotate-90" /></button>
          <Reel at={at} count={items.length} />
        </div>
        <p aria-live="polite" className="sr-only">{`${at + 1} of ${items.length}: ${item.name}`}</p>
        <Card item={item} size={sizes[item.id] || item.sizes?.[0]?.name} onSize={(s) => setSizes({ ...sizes, [item.id]: s })}
          onBuy={() => flyToBag(root.current?.querySelector(".showcase-slide[data-centre] .showcase-lift"))} />
      </> : (
        <div className="grid flex-1 place-items-center px-8 pb-10 text-center">
          <div>
            <p className="font-serif text-xl font-semibold">Nothing here matches</p>
            <button type="button" onClick={() => onShow({ cat: "", diet: "", q: "" })} className="mt-4 min-h-11 rounded-full bg-white px-5 text-sm font-semibold text-brand-dark">Show the whole menu</button>
          </div>
        </div>
      )}
    </div>
  );
}
