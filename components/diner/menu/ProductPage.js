"use client";

import { useState } from "react";
import AppShell from "@/components/AppShell";
import { Photo } from "@/components/console/kit";
import { primary } from "@/components/diner/table/TableFrame";
import { BackButton } from "@/components/Header";
import { Stepper, VegMark } from "@/components/ProductCard";
import { useBack, useCart } from "@/components/Providers";
import { DIET_META, takesMilk } from "@/lib/foodIntel";
import { formatINR, MILK_OPTIONS, resolveUnitPrice } from "@/lib/menu";
import { bagFor } from "@/modules/menu/merch";

function Choice({ label, options, value, onChange }) {
  return (
    <fieldset>
      <legend className="mb-2.5 text-[15px] font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="cursor-pointer">
            <input type="radio" name={label} checked={value === o.value} onChange={() => onChange(o.value)} className="peer sr-only" />
            <span className="inline-flex min-h-12 items-center gap-2 rounded-full bg-ink/[.05] px-5 text-[15px] transition-colors duration-150 peer-checked:bg-ink peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand">
              {o.text}{o.price && <span className="tabular-nums opacity-70">{o.price}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// "As it comes" is the café's own recipe. Dairy isn't offered for what is marked vegan.
function milksFor(item) {
  if (!takesMilk(item)) return [];
  const offered = item.diet?.includes("vegan") ? MILK_OPTIONS.filter((m) => /oat|almond/i.test(m.name)) : MILK_OPTIONS;
  return [{ value: "", text: "As it comes" }, ...offered.map((m) => ({ value: m.name, text: m.name, price: m.price ? `+${formatINR(m.price)}` : "" }))];
}

// One dish or one thing from the shop: its photo, its price, and the way into the bag.
//   most      how many can be added
//   why       why it can't be ordered right now, or null
//   children  what else there is to know about it
export default function ProductPage({ item, most, why, children }) {
  const bag = bagFor(item), shop = bag === "shop", home = shop ? "/shop" : "/menu";
  const { add } = useCart(bag);
  const back = useBack(home);
  const [size, setSize] = useState(item.sizes?.[0]?.name || "Regular");
  const [milk, setMilk] = useState("");
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const { unit } = resolveUnitPrice(item, size, milk);
  const milks = milksFor(item);
  const diet = (item.diet || []).filter((d) => DIET_META[d]).map((d) => DIET_META[d].label);

  async function put() {
    setBusy(true);
    if (await add(item, { size, milk: milk || null }, qty)) back();
    else setBusy(false);
  }
  return (
    <AppShell action={!why && <button type="button" className={primary} disabled={busy} onClick={put}>{shop ? "Add to shop bag" : "Add to bag"} · {formatINR(unit * qty)}</button>}>
      <div className="relative">
        <Photo src={item.img} alt="" className="aspect-square w-full" />
        <div className="absolute left-4 top-4"><BackButton home={home} over /></div>
      </div>
      <main className="space-y-7 px-5 pb-12 pt-6">
        <div>
          <h1 className="text-[32px] font-medium leading-tight [overflow-wrap:anywhere]">{item.name}</h1>
          <div className="mt-2 flex min-h-11 items-center justify-between gap-4">
            <p className="text-xl tabular-nums">{formatINR(unit)}</p>
            {!why && <Stepper name={item.name} qty={qty} set={setQty} least={1} most={most} />}
          </div>
          {why && <p role="status" className="mt-2 text-[15px] font-semibold text-brand-dark">{why}</p>}
          {item.desc && <p className="mt-3 text-[15px] leading-relaxed text-muted">{item.desc}</p>}
          {!shop && <p className="mt-3 flex flex-wrap items-center gap-x-2 text-sm"><VegMark veg={item.veg} />{diet.length > 0 && <span className="text-muted">{diet.join(", ")}</span>}</p>}
        </div>
        {!why && item.sizes?.length > 1 && <Choice label="Size" value={size} onChange={setSize} options={item.sizes.map((s) => ({ value: s.name, text: s.name, price: formatINR(s.price) }))} />}
        {!why && milks.length > 0 && <Choice label="Milk" value={milk} onChange={setMilk} options={milks} />}
        {children}
      </main>
    </AppShell>
  );
}
