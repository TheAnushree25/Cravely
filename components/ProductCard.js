"use client";

import Link from "next/link";
import Icon from "./console/Icon";
import { Photo } from "./console/kit";
import { useCart } from "./Providers";
import { formatINR } from "@/lib/menu";

// The price of what "Add" adds: the first size, named when there are others.
export const priceText = (item) => {
  const size = item.sizes?.[0];
  return `${formatINR(size?.price ?? item.price)}${item.sizes?.length > 1 ? ` · ${size.name}` : ""}`;
};

// The marks every Indian menu carries: a green dot, or a brown triangle for non-veg.
export function VegMark({ veg }) {
  const meat = veg === false;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={`grid h-[15px] w-[15px] shrink-0 place-items-center rounded-[3px] border-[1.5px] border-current ${meat ? "text-[#9a4a2a]" : "text-[#25834a]"}`}>
        <span className={`h-[7px] w-[7px] bg-current ${meat ? "[clip-path:polygon(50%_0,0_100%,100%_100%)]" : "rounded-full"}`} />
      </span>
      {meat ? "Non-veg" : "Veg"}
    </span>
  );
}

const round = "grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors duration-150 hover:bg-ink/[.05] disabled:opacity-30";

export function Stepper({ name, qty, set, least = 0, most = Infinity }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-ink/[.05]">
      <button type="button" className={round} aria-label={`Remove one ${name}`} disabled={qty <= least} onClick={() => set(qty - 1)}><Icon name="minus" size={18} /></button>
      <span aria-live="polite" className="min-w-5 text-center text-[15px] font-semibold tabular-nums">{qty}</span>
      <button type="button" className={round} aria-label={`Add one ${name}`} disabled={qty >= most} onClick={() => set(qty + 1)}><Icon name="plus" size={18} /></button>
    </span>
  );
}

// "Add", which becomes a counter once the item is in the bag.
export function AddButton({ item }) {
  const { add, dec, qtyOf } = useCart();
  const qty = qtyOf(item.id);
  if (qty) return <Stepper name={item.name} qty={qty} set={(n) => (n > qty ? add(item) : dec(item))} />;
  return (
    <button type="button" aria-label={`Add ${item.name}`} onClick={() => add(item)}
      className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-brand-tint px-5 text-sm font-bold text-brand-dark transition-colors duration-150 hover:bg-brand hover:text-white">Add</button>
  );
}

// One thing, sold by its photo. The whole card is the way to it.
export function PhotoCard({ item, href, note, className = "" }) {
  return (
    <Link href={href} className={`block ${className}`}>
      <Photo src={item.img} className="aspect-[4/5] w-full rounded-3xl" />
      <span className="mt-3 block text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">{item.name}</span>
      <span className="mt-0.5 block text-[15px] tabular-nums text-muted">{priceText(item)}</span>
      {note && <span className="block text-[13px] font-semibold text-brand-dark">{note}</span>}
    </Link>
  );
}

// The same as one line of a list, with a reason under the name.
export function ItemRow({ item, note }) {
  const { accepting } = useCart();
  return (
    <li className="flex items-center gap-4 py-4">
      <Link href={`/item/${item.id}`} className="flex min-w-0 flex-1 items-center gap-4">
        <Photo src={item.img} className="h-20 w-20 rounded-2xl" />
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">{item.name}</span>
          {note && <span className="mt-0.5 block text-[13px] text-muted">{note}</span>}
          <span className="mt-0.5 block text-[15px] tabular-nums">{priceText(item)}</span>
        </span>
      </Link>
      {accepting && <AddButton item={item} />}
    </li>
  );
}
