"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { currentItem } from "@/modules/access/nav";
import { useApi } from "./api";
import { Button, buttonClass, Loading } from "./kit";
import Icon from "./Icon";
import Search from "./Search";

const Me = createContext(null);
// The signed-in person, on any page inside a console.
export const useMe = () => useContext(Me);
export const useCan = (cap) => !!useContext(Me)?.caps?.includes(cap);
export const useGrant = (area, write = false) => { const g = useContext(Me)?.areas?.[area]; return write ? g === "full" : !!g; };


function Nav({ groups, current, onPick, dark }) {
  return groups.map((g) => (
    <div key={g.group} className="mb-5">
      <p className={`px-3 pb-1.5 text-[12px] font-semibold ${dark ? "text-white/55" : "text-muted"}`}>{g.group}</p>
      {g.items.map((i) => {
        const on = i.href === current;
        return (
          <Link key={i.href} href={i.href} onClick={onPick} aria-current={on ? "page" : undefined}
            className={`flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition duration-150 ${dark
              ? on ? "bg-white/15 text-white" : "text-white/75 hover:bg-white/10"
              : on ? "bg-white text-ink shadow-[0_0_0_1px_rgb(74_14_31/.05),0_6px_16px_-10px_rgb(74_14_31/.35)]" : "text-ink/65 hover:bg-ink/[.04] hover:text-ink"}`}>
            <Icon name={i.icon} size={19} className={on && !dark ? "text-brand" : ""} />{i.label}
          </Link>
        );
      })}
    </div>
  ));
}

// The frame around every console page: menu, sign-out and the checks that send someone to
// sign in when their session is over.
export default function Shell({ meUrl, login, search, navFor, homeFor, head, foot, banner, dark = false, children }) {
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
        <main className="console grid min-h-dvh place-items-center px-6 text-center">
          <div className="max-w-sm">
            <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-error-tint text-error"><Icon name="lock" size={26} /></span>
            <h1 className="text-xl font-bold">You can&apos;t open this</h1>
            <p role="alert" className="mt-2 text-sm text-muted">{leaveError || me.error.message}</p>
            <div className="mt-5 flex justify-center gap-2">
              {!me.error.status && <Button onClick={me.reload}>Try again</Button>}
              <Button tone="plain" disabled={leaving} onClick={leave}>Use another account</Button>
            </div>
          </div>
        </main>
      );
    }
    return <main className="console grid min-h-dvh place-items-center"><div className="w-56"><Loading /></div></main>;
  }

  const current = currentItem(groups, path);
  const find = search?.(me.data);
  const menu = <Nav groups={groups} current={current} dark={dark} onPick={() => setOpen(false)} />;
  const line = dark ? "border-white/10" : "border-line/80";
  const ground = dark ? "bg-brand-dark text-white" : "bg-canvas";
  const account = (
    <div className={`border-t ${line} p-3`}>
      <div className="px-3 pb-2"><p className="truncate text-sm font-bold">{me.data.name}</p><p className={`text-[13px] ${dark ? "text-white/60" : "text-muted"}`}>{me.data.roleLabel}</p></div>
      {foot}
      {leaveError && <p role="alert" className="p-3 text-sm">{leaveError}</p>}
      <button type="button" disabled={leaving} onClick={leave} className={`flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold ${dark ? "text-white/75 hover:bg-white/10" : "text-muted hover:bg-canvas"}`}><Icon name="out" size={19} />{leaving ? "Signing out…" : "Sign out"}</button>
    </div>
  );

  return (
    <Me.Provider value={me.data}>
      <a href="#page" className={`${buttonClass()} sr-only z-50 focus:not-sr-only focus:fixed focus:left-4 focus:top-4`}>Skip to the page</a>
      <div className={`console min-h-dvh lg:flex ${dark ? "platform" : "cafe-console"}`}>
        <aside className={`sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r ${line} ${ground} lg:flex`}>
          <div className="px-5 pb-3 pt-5">{head}</div>
          <nav aria-label="Console" className="min-h-0 flex-1 overflow-y-auto p-3">{find && <Search dark={dark} {...find} />}{menu}</nav>
          {account}
        </aside>

        <div className={`sticky top-0 z-30 flex items-center justify-between border-b ${line} ${ground} px-4 py-2.5 lg:hidden`}>
          {head}
          <div className="flex items-center">
          {find && <Link href={find.page} aria-label={find.hint} className="grid h-11 w-11 place-items-center rounded-xl"><Icon name="search" size={21} /></Link>}
          <button type="button" aria-expanded={open} aria-controls="console-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)} className="grid h-11 w-11 place-items-center rounded-xl"><Icon name={open ? "close" : "bars"} size={24} /></button>
          </div>
        </div>
        {open && (
          <div id="console-menu" className={`fixed inset-x-0 bottom-0 top-[65px] z-30 overflow-y-auto ${ground} lg:hidden`}>
            <nav aria-label="Console" className="p-3">{menu}</nav>
            {account}
          </div>
        )}

        <div className="console-pages min-w-0 flex-1">
          {banner?.(me.data)}
          <main key={path} id="page" tabIndex={-1} className="mx-auto w-full max-w-[1200px] px-4 py-6 outline-none has-[[data-wide]]:max-w-none sm:px-6 lg:px-9 lg:py-9">{away ? <Loading /> : children}</main>
        </div>
      </div>
    </Me.Provider>
  );
}
