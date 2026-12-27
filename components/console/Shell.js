"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import { currentItem } from "@/modules/access/nav";
import { useApi } from "./api";
import { consoleFont } from "./font";
import { Button, buttonClass, Loading } from "./kit";
import Icon from "./Icon";
import Search from "./Search";

const Me = createContext(null);
// The signed-in person, on any page inside a console.
export const useMe = () => useContext(Me);
export const useCan = (cap) => !!useContext(Me)?.caps?.includes(cap);
export const useGrant = (area, write = false) => { const g = useContext(Me)?.areas?.[area]; return write ? g === "full" : !!g; };

const initials = (name) => String(name || "").replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]).join("").toUpperCase() || "?";

// The console's logo: a picture, or the first letter on chocolate.
const Mark = ({ brand, size }) => (brand.logo
  ? <img src={brand.logo} alt="" width={size} height={size} className="shrink-0 rounded-[30%]" />
  : <span aria-hidden="true" style={{ width: size, height: size, fontSize: Math.round(size * 0.46) }} className="grid shrink-0 place-items-center rounded-[30%] bg-brand font-semibold text-white">{brand.letter}</span>);

// One tile of the side rail: a part of the console, or a way out of it.
function Tile({ href, icon, label, on, onClick, busy, newTab }) {
  const look = `rail-item flex w-[74px] flex-col items-center gap-1 rounded-2xl px-1 pb-2 pt-2.5 text-[11.5px] font-medium leading-tight transition duration-150 ${on ? "bg-brand text-white" : "text-muted hover:bg-brand-tint hover:text-brand-dark"}`;
  const inside = <><Icon name={icon} size={22} /><span className="max-w-full truncate">{label}</span></>;
  if (!href) return <button type="button" disabled={busy} onClick={onClick} className={`${look} disabled:opacity-60`}>{inside}</button>;
  return <Link href={href} aria-current={on ? "true" : undefined} target={newTab ? "_blank" : undefined} rel={newTab ? "noreferrer" : undefined} className={look}>{inside}</Link>;
}

// The pages of the open part, as tabs along the top.
function Pages({ group, current }) {
  const on = useRef(null), box = useRef(null);
  const [more, setMore] = useState(false); // tabs hidden past the right edge
  // On a narrow screen the open page's tab may sit past the edge: bring it into view.
  useEffect(() => { on.current?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [current]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const check = () => setMore(el.scrollWidth - el.scrollLeft - el.clientWidth > 4);
    check();
    el.addEventListener("scroll", check, { passive: true });
    const watch = new ResizeObserver(check);
    watch.observe(el);
    return () => { el.removeEventListener("scroll", check); watch.disconnect(); };
  }, [group]);
  if (!group) return null;
  if (group.items.length < 2) return <p className="truncate text-[15px] font-semibold">{group.group}</p>;
  return (
    <nav ref={box} aria-label={group.group} className={`no-scrollbar -my-1 flex min-w-0 gap-0.5 overflow-x-auto py-1 2xl:gap-1 ${more ? "tabs-more" : ""}`}>
      {group.items.map((i) => {
        const here = i.href === current;
        return (
          <Link key={i.href} ref={here ? on : undefined} href={i.href} aria-current={here ? "page" : undefined}
            className={`flex h-10 shrink-0 items-center whitespace-nowrap rounded-xl px-2.5 text-[13px] font-medium transition duration-150 2xl:px-3 2xl:text-[13.5px] ${here ? "shadow-soft bg-white text-brand-dark ring-1 ring-inset ring-brand/30" : "text-muted hover:bg-white/70 hover:text-ink"}`}>
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}

const Avatar = ({ name, className = "h-10 w-10" }) => <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-xl bg-accent text-[13px] font-semibold text-brand-dark ${className}`}>{initials(name)}</span>;

// Who is signed in, top right, the way the till shows its cashier.
const Profile = ({ me }) => (
  <div className="shadow-soft flex min-w-0 items-center gap-3 rounded-2xl bg-white p-1.5 xl:pr-4">
    <Avatar name={me.name} />
    <span className="sr-only min-w-0 xl:not-sr-only"><span className="block text-[12px] leading-4 text-muted">{me.roleLabel}</span><span className="block max-w-[150px] truncate text-sm font-semibold leading-5">{me.name}</span></span>
  </div>
);

// The whole menu, for a phone.
function Menu({ groups, current, onPick }) {
  return groups.map((g) => (
    <div key={g.group} className="mb-4">
      <p className="flex items-center gap-2 px-3 pb-1.5 text-[12px] font-semibold text-muted"><Icon name={g.icon || "list"} size={15} />{g.group}</p>
      {g.items.map((i) => {
        const on = i.href === current;
        return (
          <Link key={i.href} href={i.href} onClick={onPick} aria-current={on ? "page" : undefined}
            className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium ${on ? "bg-brand text-white" : "text-ink/80 hover:bg-brand-tint"}`}>
            <Icon name={i.icon} size={19} />{i.label}
          </Link>
        );
      })}
    </div>
  ));
}

// The frame around every console page: the side rail of its parts, the pages of the open part
// along the top, search, news and who is signed in, and the checks that send someone to sign
// in when their session is over.
//   brand  { name, note, logo?, letter? }   links(me)  more rail tiles above Logout
//   bell(me)  the bell's button and panel   banner(me)  a line above every page
export default function Shell({ meUrl, login, search, navFor, homeFor, brand, links, bell, banner, children }) {
  const path = usePathname();
  const router = useRouter();
  const me = useApi(meUrl);
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState("");
  async function leave() {
    setLeaveError("");
    setLeaving(true);
    try {
      await signOut({ redirect: false });
      window.location.assign(login);
    } catch {
      setLeaveError("Could not sign out. Check your connection and try again.");
      setLeaving(false);
    }
  }
  const signedOut = me.error?.status === 401;
  const groups = me.data ? navFor(me.data) : [];
  const home = me.data && homeFor?.(me.data);

  useEffect(() => { if (signedOut) window.location.assign(`${login}?next=${encodeURIComponent(path)}`); }, [signedOut, login, path]);
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const escape = e => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open]);
  // A role without an overview starts on its own first page.
  const away = !!home && path === "/admin" && home !== path;
  useEffect(() => { if (away) router.replace(home); }, [away, home, router]);

  if (!me.data) {
    if (me.error && !signedOut) {
      return (
        <main className={`console ${consoleFont.variable} grid min-h-dvh place-items-center px-6 text-center`}>
          <div className="sheet max-w-sm p-8">
            <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-error-tint text-error"><Icon name="lock" size={26} /></span>
            <h1 className="text-xl">You can&apos;t open this</h1>
            <p role="alert" className="mt-2 text-sm text-muted">{leaveError || me.error.message}</p>
            <div className="mt-5 flex justify-center gap-2">
              {!me.error.status && <Button onClick={me.reload}>Try again</Button>}
              <Button tone="plain" disabled={leaving} onClick={leave}>Use another account</Button>
            </div>
          </div>
        </main>
      );
    }
    return <main className={`console ${consoleFont.variable} grid min-h-dvh place-items-center`}><div className="w-56"><Loading /></div></main>;
  }

  const current = currentItem(groups, path);
  const part = groups.find((g) => g.items.some((i) => i.href === current));
  const find = search?.(me.data);
  const more = links?.(me.data) || [];
  const first = groups[0]?.items[0]?.href || home || path;

  return (
    <Me.Provider value={me.data}>
      <a href="#page" className={`${buttonClass()} sr-only z-50 focus:not-sr-only focus:fixed focus:left-4 focus:top-4`}>Skip to the page</a>
      <div className={`console ${consoleFont.variable} min-h-dvh`}>
        <aside className="rail fixed inset-y-0 left-0 z-30 hidden w-[100px] flex-col items-center overflow-y-auto border-r border-line bg-white py-6 lg:flex">
          <Link href={first} aria-label={`${brand.name}, ${brand.note}`} className="mb-7 shrink-0 rounded-[30%]"><Mark brand={brand} size={46} /></Link>
          <nav aria-label="Console" className="flex flex-1 flex-col items-center gap-2">
            {groups.map((g) => <Tile key={g.group} href={g.items[0].href} icon={g.icon || g.items[0].icon} label={g.short || g.group} on={g === part} />)}
          </nav>
          <div className="mt-6 flex flex-col items-center gap-2">
            {more.map((l) => <Tile key={l.href} {...l} />)}
            <Tile icon="out" label={leaving ? "Leaving…" : "Logout"} busy={leaving} onClick={leave} />
          </div>
        </aside>

        <header className="mobile-bar sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-white px-4 py-2.5 lg:hidden">
          <Link href={first} className="flex min-w-0 items-center gap-2.5">
            <Mark brand={brand} size={38} />
            <span className="min-w-0"><span className="block truncate text-sm font-semibold leading-tight">{brand.name}</span><span className="block text-[12px] text-muted">{brand.note}</span></span>
          </Link>
          <div className="flex items-center">
            {find && <Link href={find.page} aria-label={find.hint} className="grid h-11 w-11 place-items-center rounded-xl"><Icon name="search" size={21} /></Link>}
            <button type="button" aria-expanded={open} aria-controls="console-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)} className="grid h-11 w-11 place-items-center rounded-xl"><Icon name={open ? "close" : "bars"} size={24} /></button>
          </div>
        </header>
        {open && (
          <div id="console-menu" className="fixed inset-x-0 bottom-0 top-[63px] z-30 overflow-y-auto bg-white lg:hidden">
            <nav aria-label="Console" className="p-3"><Menu groups={groups} current={current} onPick={() => setOpen(false)} /></nav>
            <div className="border-t border-line p-3">
              <div className="flex items-center gap-3 px-3 pb-3"><Avatar name={me.data.name} /><span className="min-w-0"><span className="block truncate text-sm font-semibold">{me.data.name}</span><span className="block text-[13px] text-muted">{me.data.roleLabel}</span></span></div>
              {more.map((l) => <Link key={l.href} href={l.href} target={l.newTab ? "_blank" : undefined} rel={l.newTab ? "noreferrer" : undefined} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-ink/80 hover:bg-brand-tint"><Icon name={l.icon} size={19} />{l.label}</Link>)}
              <button type="button" disabled={leaving} onClick={leave} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-muted hover:bg-brand-tint"><Icon name="out" size={19} />{leaving ? "Signing out…" : "Sign out"}</button>
            </div>
          </div>
        )}

        <div className="console-pages min-w-0 lg:pl-[100px]">
          <div className="topbar z-20 px-4 pt-3 sm:px-6 lg:sticky lg:top-0 lg:px-8 lg:pb-3 lg:pt-4">
            <div className="topbar-inner mx-auto flex min-h-11 w-full max-w-[1240px] items-center gap-3">
              <div className="min-w-0 flex-1"><Pages group={part} current={current} /></div>
              {find && <div className="hidden lg:block"><Search {...find} /></div>}
              {bell?.(me.data)}
              <div className="hidden lg:block"><Profile me={me.data} /></div>
            </div>
          </div>
          {banner?.(me.data)}
          <main key={path} id="page" tabIndex={-1} className="mx-auto w-full max-w-[1240px] px-4 pb-12 pt-4 outline-none has-[[data-wide]]:max-w-none sm:px-6 lg:px-8">{away ? <Loading /> : children}</main>
        </div>
        {leaveError && <p role="alert" className="fixed bottom-4 left-4 z-50 rounded-xl bg-error-tint px-4 py-3 text-sm font-medium text-error shadow-pop lg:left-[116px]">{leaveError}</p>}
      </div>
    </Me.Provider>
  );
}
