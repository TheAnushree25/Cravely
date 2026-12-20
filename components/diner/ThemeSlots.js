"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Photo } from "@/components/console/kit";
import { themeOf } from "@/modules/branding/variants";

// The places a café can give its own look. `brand` is what /api/brand answers; the look comes
// from the fixed list in modules/branding/variants.js, and anything else is the usual one.

const nameOf = (brand) => brand.storeName || brand.name || "";

// The café's logo, or its first letter when there is none or it can't be loaded.
export function Logo({ brand, className = "h-10 w-10" }) {
  const [gone, setGone] = useState(false);
  useEffect(() => setGone(false), [brand.logo]);
  return brand.logo && !gone
    ? <img src={brand.logo} alt="" onError={() => setGone(true)} className={`shrink-0 rounded-2xl object-contain ${className}`} />
    : <span aria-hidden className={`grid shrink-0 place-items-center rounded-2xl bg-brand font-serif text-lg font-semibold text-white ${className}`}>{[...nameOf(brand)][0]}</span>;
}

// The top of the menu. `photo` is a banner or one of the café's own items; without one the
// photo look is the coloured band.
export function Hero({ brand, line, photo, children }) {
  const { hero } = themeOf(brand.theme);
  const words = (
    <>
      <h1 className="text-[28px] font-medium leading-tight [overflow-wrap:anywhere]">{nameOf(brand)}</h1>
      {line && <p className="mt-1 text-sm opacity-80">{line}</p>}
      {children}
    </>
  );
  if (hero === "plain") return <section>{words}</section>;
  if (hero === "photo" && photo) {
    return (
      <section className="sheet overflow-hidden">
        <img src={photo} alt="" className="h-44 w-full object-cover" />
        <div className="px-5 pb-5 pt-4">{words}</div>
      </section>
    );
  }
  return <section className="rounded-[1.25rem] bg-brand px-5 py-6 text-white">{words}</section>;
}

// One item of the menu. `price` is ready to show, `action` is the button that adds it, and
// `children` are the small facts under the description.
export function ItemCard({ brand, item, href, price, action, children }) {
  const { itemCard } = themeOf(brand.theme);
  // The name is the link people hear and reach with the keyboard; the picture only repeats it.
  const picture = (size) => {
    const photo = <Photo src={item.img} className={`rounded-2xl ${size}`} />;
    return href ? <Link href={href} tabIndex={-1} aria-hidden="true" className="block shrink-0">{photo}</Link> : photo;
  };
  const words = (
    <>
      <span className="block text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">{item.name}</span>
      {item.desc && <span className="mt-0.5 line-clamp-2 text-[13px] text-muted">{item.desc}</span>}
    </>
  );
  return (
    <article className={`border-b border-line/70 py-4 ${itemCard === "row" ? "flex gap-4" : ""}`}>
      {itemCard === "row" && picture("h-20 w-20")}
      {itemCard === "photo" && item.img && <div className="mb-3">{picture("h-44 w-full")}</div>}
      <div className="min-w-0 flex-1">
        {href ? <Link href={href} className="block">{words}</Link> : words}
        {children}
        <div className="mt-2 flex items-center justify-between gap-3"><span className="text-sm font-bold">{price}</span>{action}</div>
      </div>
    </article>
  );
}

// `note` is the outlet's own line, from its bill settings. It is printed with every look.
export function ReceiptFooter({ brand, note }) {
  const { receiptFooter } = themeOf(brand.theme);
  const contact = receiptFooter === "contact" && [brand.contactPhone, brand.contactEmail].filter(Boolean).join(" · ");
  if (receiptFooter === "plain" && !note) return null;
  return (
    <footer className="mt-6 border-t border-line/70 pt-5 text-center text-[13px]">
      {receiptFooter !== "plain" && <p className="font-serif text-lg font-medium">Thank you for coming</p>}
      {note && <p className="mt-1">{note}</p>}
      {contact && <p className="mt-1 text-muted [overflow-wrap:anywhere]">{contact}</p>}
    </footer>
  );
}

export function EmptyMenu({ brand }) {
  const { emptyMenu } = themeOf(brand.theme);
  return (
    <section className="px-6 py-14 text-center">
      {emptyMenu === "logo" && <div className="mb-5 flex justify-center"><Logo brand={brand} className="h-16 w-16" /></div>}
      <h2 className="text-[26px] font-medium leading-tight">Nothing on the menu right now</h2>
      <p className="mt-2 text-sm text-muted">Please ask the team what they have today.</p>
      {emptyMenu === "contact" && brand.contactPhone && (
        <a href={`tel:${brand.contactPhone.replace(/[^\d+]/g, "")}`} className="table-primary mt-6 inline-flex min-h-12 items-center rounded-xl px-6 text-sm font-semibold">Call {brand.contactPhone}</a>
      )}
    </section>
  );
}
