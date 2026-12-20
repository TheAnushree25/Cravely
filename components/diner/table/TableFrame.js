import Link from "next/link";
import AppShell from "@/components/AppShell";

export const primary = "table-primary flex w-full min-h-14 items-center justify-center gap-3 rounded-2xl px-5 py-3 text-center text-base font-bold transition-transform active:scale-[.98] disabled:opacity-60 motion-reduce:transition-none";
export const secondary = "flex min-h-12 items-center justify-center gap-2 text-sm font-semibold underline underline-offset-4";

const paths = {
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  check: "m5 12 4 4L19 6",
  cup: "M3 8h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6ZM17 9h1a3 3 0 0 1 0 6h-1M7 3v2m5-2v2",
  scan: "M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M3 12h18",
};
export function Icon({ name, size = 20 }) {
  return <svg aria-hidden="true" className="shrink-0" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

export function TableFrame({ cafe, branch, title, children, photo = true }) {
  return <AppShell nav={false}>
    <main className="table-flow [overflow-wrap:anywhere]">
      {photo && <img alt="" src="/img/shoku-flatlay.webp" className="h-[clamp(145px,31svh,300px)] w-full object-cover object-[center_57%]" />}
      <div className="px-6 pb-8 pt-7">
        {cafe && <p className="mb-4 flex items-center gap-2 text-sm font-bold"><Icon name="cup" />{cafe}</p>}
        <h1 className="text-[2.5rem] font-semibold leading-[1.1] tracking-tight">{title}</h1>
        {branch && <p className="mt-3 flex items-center gap-2 text-sm font-medium text-muted"><Icon name="pin" size={17} />{branch}</p>}
        {children}
      </div>
    </main>
  </AppShell>;
}

export function Loading({ label }) {
  return <AppShell nav={false}><main role="status" className="px-6 py-14 text-muted">
    <div className="mb-6 h-32 rounded-xl bg-brand-tint motion-safe:animate-pulse" />{label}
  </main></AppShell>;
}

export function Help({ title, message, retry }) {
  return <TableFrame title={title}>
    <p className="my-6 text-base leading-relaxed text-muted">{message}</p>
    {retry && <button className={primary} onClick={retry}>Try again</button>}
    <Link className={retry ? secondary : primary} href="/menu">Browse menu <Icon name="arrow" /></Link>
    <Link className={secondary} href="/track">Find my order</Link>
  </TableFrame>;
}
