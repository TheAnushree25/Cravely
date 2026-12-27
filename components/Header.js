"use client";

import Link from "next/link";
import Icon from "./console/Icon";
import { Logo } from "./diner/ThemeSlots";
import TableBanner from "./diner/table/TableBanner";
import { useBack, useCart } from "./Providers";

// The top of the menu: where this phone orders from, and the search. `extra` sits at the end of the first row.
export default function Header({ brand, search, onSearch, extra = null }) {
  const { table, branch } = useCart();
  return (
    <header className="sticky top-0 z-30 bg-white/90 px-5 pb-3 pt-3 backdrop-blur-md">
      <div className="flex min-h-12 items-center gap-3.5">
        <Link href="/menu" aria-label={brand.storeName || brand.name}><Logo brand={brand} className="h-11 w-11" /></Link>
        <div className="min-w-0 flex-1">
          {table ? <TableBanner /> : branch && <p className="truncate text-[15px] font-semibold">Pickup<span className="block truncate text-[13px] font-normal text-muted">{branch}</span></p>}
        </div>
        {extra}
      </div>
      <label className="mt-2.5 flex min-h-12 items-center gap-3 rounded-2xl bg-ink/[.05] pl-4 pr-1 text-muted focus-within:ring-2 focus-within:ring-brand/30">
        <Icon name="search" />
        <input type="search" value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Search the menu" aria-label="Search the menu" maxLength={60}
          className="min-h-11 w-full min-w-0 bg-transparent text-base text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden" />
        {search && <button type="button" onClick={() => onSearch("")} aria-label="Clear the search" className="grid h-11 w-11 shrink-0 place-items-center"><Icon name="close" size={18} /></button>}
      </label>
    </header>
  );
}

// A round way back. `over` a photo it needs a white disc to stay visible.
export function BackButton({ home, over = false }) {
  const back = useBack(home);
  return (
    <button type="button" onClick={back} aria-label="Back"
      className={`grid h-11 w-11 place-items-center rounded-full transition-colors duration-150 print:hidden ${over ? "bg-white shadow-pop" : "-ml-3 hover:bg-ink/[.05]"}`}>
      <Icon name="down" size={22} className="rotate-90" />
    </button>
  );
}

// The top of every other page: the way back, one large heading, at most one line.
export function PageTop({ title, note, home }) {
  return (
    <div className="pt-3">
      {home && <BackButton home={home} />}
      <h1 className={`text-[32px] font-medium leading-tight [overflow-wrap:anywhere] ${home ? "mt-1" : "pt-5"}`}>{title}</h1>
      {note && <p className="mt-1.5 text-[15px] text-muted">{note}</p>}
    </div>
  );
}
