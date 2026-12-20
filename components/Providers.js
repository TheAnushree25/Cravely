"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SessionProvider, signOut } from "next-auth/react";
import { resolveUnitPrice } from "@/lib/menu";
import Icon from "./console/Icon";

/* ----------------------------- Bags ----------------------------- */
const CartCtx = createContext(null);
const EMPTY = { lines: [], version: 1, note: "", ready: false, failed: false, saving: false };
const keyOf = (id, size, milk) => [id, size, milk || ""].join("|");

// One phone has two bags: food, and shop goods for pickup. The server keeps them. A changed
// number shows at once and is corrected when the server answers.
export function useCart(bag = "food") {
  const ctx = useContext(CartCtx);
  if (!ctx) throw new Error("useCart must be used inside <Providers>");
  const { bags, place, change, refresh, want } = ctx;
  useEffect(want, [want]);
  const { lines, version, note, ready, failed, saving } = bags[bag];
  const good = lines.filter((l) => l.available !== false);

  // Both answer true once the server agrees, false when it said no (and then say why).
  function add(item, { size = item.sizes?.[0]?.name || "Regular", milk = null } = {}, qty = 1) {
    const key = keyOf(item.id, size, milk);
    return change(bag, "add", { itemId: item.id, size, milk: milk || "", qty }, (now) => (now.some((l) => l.key === key)
      ? now.map((l) => (l.key === key ? { ...l, qty: l.qty + qty } : l))
      : [...now, { key, id: item.id, name: item.name, img: item.img, size, milk, qty, unit: resolveUnitPrice(item, size, milk).unit, available: true }]));
  }
  function setQty(key, qty) {
    const line = lines.find((l) => l.key === key);
    if (!line) return Promise.resolve(false);
    return change(bag, qty > 0 ? "set" : "remove", { itemId: line.id, size: line.size, milk: line.milk || "", qty },
      (now) => (qty > 0 ? now.map((l) => (l.key === key ? { ...l, qty } : l)) : now.filter((l) => l.key !== key)));
  }
  return {
    lines, ready, failed, saving, add, setQty, ...place,
    cartVersion: version, cartNote: note, refreshCart: refresh,
    count: lines.reduce((s, l) => s + l.qty, 0),
    subtotal: good.reduce((s, l) => s + l.unit * l.qty, 0),
    qtyOf: (id) => lines.filter((l) => l.id === id).reduce((s, l) => s + l.qty, 0),
    // One less of an item: the usual size first, else whichever is there.
    dec(item) {
      const line = lines.find((l) => l.key === keyOf(item.id, item.sizes?.[0]?.name || "Regular", null)) || lines.find((l) => l.id === item.id);
      if (line) setQty(line.key, line.qty - 1);
    },
  };
}

function CartProvider({ children }) {
  const [bags, setBags] = useState({ food: EMPTY, shop: EMPTY });
  const [place, setPlace] = useState({ table: null, branch: "", accepting: true, reason: null });
  const [problem, setProblem] = useState("");
  const wanted = useRef(false);
  const waiting = useRef({ food: 0, shop: 0 }); // changes on their way to the server
  const last = useRef(Promise.resolve());

  const put = useCallback((bag, cart) => setBags((b) => ({
    ...b, [bag]: { ready: true, failed: false, saving: false, version: cart.version, note: cart.note || "", lines: cart.lines.map((l) => ({ ...l, id: l.itemId })) },
  })), []);

  const load = useCallback(async (bag) => {
    const res = await fetch(bag === "shop" ? "/api/cart?bag=shop" : "/api/cart", { cache: "no-store" });
    if (!res.ok) throw new Error("The bag could not be loaded.");
    const cart = await res.json();
    put(bag, cart);
    const { tableId: id, table: label, branch, accepting, reason } = cart;
    setPlace({ table: id ? { id, label, branch, accepting } : null, branch, accepting, reason });
  }, [put]);

  // Food first, then shop: on a new phone the first request sets the cookie both hang on.
  const refresh = useCallback(async () => {
    try { await load("food"); await load("shop"); }
    catch { setBags((b) => Object.fromEntries(Object.entries(b).map(([bag, s]) => [bag, { ...s, ready: true, failed: !s.ready || s.failed }]))); }
  }, [load]);

  // Loaded when the first part of a page asks for a bag, so the consoles and the website never do.
  const want = useCallback(() => {
    if (wanted.current) return;
    wanted.current = true;
    refresh();
  }, [refresh]);

  useEffect(() => {
    const look = () => { if (wanted.current && !waiting.current.food && !waiting.current.shop && document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [refresh]);

  useEffect(() => {
    if (!problem) return;
    const t = setTimeout(() => setProblem(""), 7000);
    return () => clearTimeout(t);
  }, [problem]);

  // Changes go to the server one after another. Only the last answer is shown, so tapping
  // plus three times doesn't jump back and forth.
  const change = useCallback((bag, op, line, guess) => {
    setBags((b) => ({ ...b, [bag]: { ...b[bag], saving: true, lines: guess(b[bag].lines) } }));
    waiting.current[bag]++;
    const step = last.current.then(async () => {
      let ok = false, data = { error: "Check your connection and try again." };
      try {
        const res = await fetch("/api/cart", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bag, op, line }) });
        data = await res.json();
        ok = res.ok;
      } catch { /* the message above says it */ }
      waiting.current[bag]--;
      const cart = ok ? data : data.cart;
      if (!waiting.current[bag]) {
        if (cart) put(bag, cart);
        else await load(bag).catch(() => setBags((b) => ({ ...b, [bag]: { ...b[bag], saving: false, failed: true } })));
      }
      setProblem(ok ? "" : data.error || "Your bag couldn’t be changed. Try again.");
      return ok;
    });
    last.current = step;
    return step;
  }, [load, put]);

  return (
    <CartCtx.Provider value={{ bags, place, change, refresh, want }}>
      {children}
      {problem && (
        <div role="alert" className="fade-up fixed inset-x-4 bottom-28 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-ink py-1 pl-5 pr-1 text-sm text-white shadow-pop">
          {problem}
          <button type="button" aria-label="Close" onClick={() => setProblem("")} className="grid h-11 w-11 shrink-0 place-items-center"><Icon name="close" size={18} /></button>
        </div>
      )}
    </CartCtx.Provider>
  );
}

/* ----------------------------- Going back ----------------------------- */
// The pages seen since this tab opened, so a back button knows whether there is one to go to.
const trail = [];

function Trail() {
  const path = usePathname();
  useEffect(() => {
    if (trail.at(-2) === path) trail.pop();
    else if (trail.at(-1) !== path) trail.push(path);
  }, [path]);
  return null;
}

// Back to where the guest came from, at the same place in the list; `home` when this page
// was opened from outside.
export function useBack(home = "/menu") {
  const router = useRouter();
  return () => (trail.length > 1 ? router.back() : router.push(home));
}

/* ----------------------------- This browser ----------------------------- */
// What the app remembers here: cravely.brand (the café's colours, for a quick first paint)
// and cravely.missed (what "order again" couldn't add). shoku.* are names of earlier versions.
const OURS = /^(cravely|shoku)\./;

function forget() {
  for (const store of [window.localStorage, window.sessionStorage]) {
    for (const key of Object.keys(store)) if (OURS.test(key)) store.removeItem(key);
  }
}

// Signing out takes the table, the bags and the way into past orders off this phone as well.
export async function leaveAccount() {
  const res = await fetch("/api/table-session", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ signOut: true }) });
  if (!res.ok) throw new Error("Couldn’t sign out. Try again.");
  forget();
  await signOut({ callbackUrl: `${window.location.origin}/` });
}

/* ----------------------------- Brand (white-label) ----------------------------- */
const BrandCtx = createContext(null);

export function useBrand() {
  const ctx = useContext(BrandCtx);
  if (!ctx) throw new Error("useBrand must be used inside <Providers>");
  return ctx;
}

export function hexToChannels(hex) {
  const m = hex.replace("#", "");
  const n = parseInt(m.length === 3 ? m.split("").map((c) => c + c).join("") : m, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(" ");
}

const DEFAULTS = {
  name: "Cravely",
  brandHex: "#761631",
  darkHex: "#4A0E1F",
  font: "Inter",
  subdomain: "cravely",
  aiAssistant: true,
  aiCards: true,
  aiUpsell: true,
  aiLoyalty: false,
};

/**
 * Soft wash of a brand colour for chips and selected states: same hue,
 * lightness raised to 92%, saturation capped at 50% so a vivid brand (maroon,
 * electric blue) gives a soft wash rather than candy pink or blue. Mixing
 * toward white instead greys out muted brand colours (a dusky plum would turn
 * a dull #E4DFE0 rather than blush).
 * Takes and returns [r, g, b] channels (0-255).
 */
export function tintOf([r, g, b], lightness = 0.92, maxSaturation = 0.5) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2, d = max - min;
  const s = Math.min(maxSaturation, d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)));
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const L = Math.max(lightness, l); // never darken an already-light brand
  const c = (1 - Math.abs(2 * L - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = L - c / 2;
  const [r1, g1, b1] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r1, g1, b1].map((v) => Math.round((v + m) * 255));
}

function applyTheme(brand) {
  const root = document.documentElement;
  root.style.setProperty("--brand", hexToChannels(brand.brandHex));
  root.style.setProperty("--brand-dark", hexToChannels(brand.darkHex));
  const channels = hexToChannels(brand.brandHex).split(" ").map(Number);
  root.style.setProperty("--brand-tint", tintOf(channels).join(" "));
}

// The colours of the last visit, for the first paint. The old name is read once, for its
// colours only, because its other words are out of date.
function rememberedBrand() {
  try {
    const now = localStorage.getItem("cravely.brand");
    if (now) return JSON.parse(now);
    const { brandHex, darkHex } = JSON.parse(localStorage.getItem("shoku.brand") || "{}");
    for (const key of Object.keys(localStorage)) if (key.startsWith("shoku.")) localStorage.removeItem(key);
    return brandHex && darkHex ? { brandHex, darkHex } : {};
  } catch { return {}; }
}

function BrandProvider({ children }) {
  const [brand, setBrand] = useState(DEFAULTS);

  useEffect(() => {
    setBrand((b) => ({ ...b, ...rememberedBrand() }));
    fetch("/api/brand")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setBrand((b) => ({ ...b, ...d })))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (brand === DEFAULTS) return; // nothing known yet
    applyTheme(brand);
    try { localStorage.setItem("cravely.brand", JSON.stringify(brand)); } catch { /* private window */ }
  }, [brand]);

  return <BrandCtx.Provider value={{ brand, setBrand }}>{children}</BrandCtx.Provider>;
}

export function Providers({ children }) {
  return (
    <SessionProvider>
      <BrandProvider>
        <Trail />
        <CartProvider>{children}</CartProvider>
      </BrandProvider>
    </SessionProvider>
  );
}
