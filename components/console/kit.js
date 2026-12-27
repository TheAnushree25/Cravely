"use client";

import Link from "next/link";
import { cloneElement, isValidElement, useEffect, useId, useRef, useState } from "react";
import Icon from "./Icon";
import { buttonClass, inputClass } from "./plain";

export { buttonClass, inputClass };

// The pieces every console screen is made of, so a button, a form and a table look and
// behave the same on all of them.

export function Button({ tone = "main", small, busy, busyText = "Working…", disabled, className = "", type = "button", children, ...rest }) {
  return (
    <button type={type} disabled={disabled || busy} aria-busy={busy || undefined} className={`${buttonClass(tone, small)} ${className}`} {...rest}>
      {busy ? busyText : children}
    </button>
  );
}

export const LinkButton = ({ tone = "main", small, className = "", ...rest }) => <Link className={`${buttonClass(tone, small)} ${className}`} {...rest} />;

export function PageHead({ title, note, back, children }) {
  return (
    <header className="page-head mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {back && <Link href={back.href} className="mb-1.5 inline-flex items-center gap-1 text-[13px] font-medium text-brand-dark hover:underline">← {back.label}</Link>}
        <h1 className="text-[26px] leading-tight [overflow-wrap:anywhere] sm:text-[30px]">{title}</h1>
        {note && <p className="mt-1 max-w-2xl text-sm text-muted">{note}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

// A label, its control and a hint or problem, tied together for screen readers.
export function Field({ label, hint, error, children, className = "" }) {
  const id = useId();
  const told = error ? `${id}-e` : hint ? `${id}-h` : undefined;
  const control = isValidElement(children) ? cloneElement(children, { id: children.props.id || id, "aria-describedby": told, "aria-invalid": error ? true : undefined }) : children;
  return (
    <div className={className}>
      <label htmlFor={children?.props?.id || id} className="mb-1.5 block text-[13px] font-medium">{label}</label>
      {control}
      {error ? <p id={`${id}-e`} role="alert" className="mt-1 text-[13px] font-medium text-error">{error}</p>
        : hint ? <p id={`${id}-h`} className="mt-1 text-[13px] text-muted">{hint}</p> : null}
    </div>
  );
}

export const Input = ({ className = "", ...rest }) => <input className={`${inputClass} ${className}`} {...rest} />;
export const Textarea = ({ className = "", rows = 4, ...rest }) => <textarea rows={rows} className={`${inputClass} ${className}`} {...rest} />;
export const Select = ({ className = "", children, ...rest }) => <select className={`${inputClass} ${className}`} {...rest}>{children}</select>;

export function Check({ label, hint, className = "", ...rest }) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-start gap-3 py-2.5 text-sm has-[:disabled]:cursor-default has-[:disabled]:opacity-60 ${className}`}>
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[rgb(var(--brand))]" {...rest} />
      <span><span className="font-medium">{label}</span>{hint && <span className="block text-[13px] text-muted">{hint}</span>}</span>
    </label>
  );
}

const PILLS = {
  good: "bg-green-50 text-green-800",
  warn: "bg-amber-50 text-amber-800",
  bad: "bg-error-tint text-error",
  info: "bg-blue-50 text-blue-800",
  brand: "bg-accent text-brand-dark",
  calm: "bg-line/70 text-ink/70",
};
export const Pill = ({ tone = "calm", children }) => (
  <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${PILLS[tone] || PILLS.calm}`}>{children}</span>
);

export function Card({ title, note, action, children, className = "", flush }) {
  return (
    <section className={`sheet overflow-hidden ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-1 pt-5">
          <div><h2 className="text-base">{title}</h2>{note && <p className="mt-0.5 text-[13px] text-muted">{note}</p>}</div>
          {action}
        </div>
      )}
      <div className={flush ? "" : "p-5"}>{children}</div>
    </section>
  );
}

export function Figure({ label, value, note, tone }) {
  return (
    <div className="figure sheet p-5">
      <p className="text-[13px] font-medium text-muted">{label}</p>
      <p className={`mt-3 font-serif text-[30px] leading-none tabular-nums ${tone === "bad" ? "text-error" : "text-ink"}`}>{value}</p>
      {note && <p className="mt-2 text-[13px] text-muted">{note}</p>}
    </div>
  );
}

// Views of the same list. `items` = [{ id, label, count? }]
export function Tabs({ label, items, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="no-scrollbar shadow-soft inline-flex max-w-full gap-1 overflow-x-auto rounded-xl bg-white p-1">
      {items.map((t) => (
        <button key={t.id} type="button" aria-pressed={value === t.id} onClick={() => onChange(t.id)}
          className={`min-h-9 shrink-0 rounded-lg px-4 text-sm font-medium transition duration-150 ${value === t.id ? "bg-brand-tint text-brand-dark ring-1 ring-inset ring-brand/30" : "text-muted hover:bg-canvas hover:text-ink"}`}>
          {t.label}{t.count !== undefined && <span className={`ml-1.5 tabular-nums ${value === t.id ? "text-brand" : "opacity-70"}`}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

// columns = [{ key, label, cell?(row), end?, phone?, className? }]. `href(row)` or `onOpen(row)`
// makes the first column the way into a row. On a phone the same rows are a plain list: the
// first column on top, the `end` column on the right, `phone: false` left out.
export function Table({ label, columns, rows, rowKey = (r) => r.id, href, onOpen, empty }) {
  if (!rows.length) return empty || <Empty title="Nothing here yet" />;
  const show = (c, row) => (c.cell ? c.cell(row) : row[c.key]);
  const way = (c, row) => href ? <Link href={href(row)} className="font-semibold text-ink underline-offset-2 hover:underline">{show(c, row)}</Link>
    : onOpen ? <button type="button" onClick={() => onOpen(row)} className="text-left font-semibold text-ink underline-offset-2 hover:underline">{show(c, row)}</button>
    : show(c, row);
  const [first, ...rest] = columns.filter((c) => c.phone !== false);
  const right = rest.find((c) => c.end);
  return (
    <>
      <ul aria-label={label} className="divide-y divide-line/70 sm:hidden">
        {rows.map((row) => (
          <li key={rowKey(row)} className="flex items-start justify-between gap-4 px-5 py-3.5 text-sm">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              {way(first, row)}
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                {rest.filter((c) => c !== right).map((c) => {
                  const inside = show(c, row);
                  return inside === null || inside === undefined || inside === "" ? null : <div key={c.key}>{typeof inside === "number" ? `${c.label} ${inside}` : inside}</div>;
                })}
              </div>
            </div>
            {right && <div className="shrink-0 text-right tabular-nums">{show(right, row)}</div>}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto sm:block" tabIndex={0} role="region" aria-label={label}>
        <table className="w-full min-w-[600px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line/80">
              {columns.map((c) => <th key={c.key} scope="col" className={`whitespace-nowrap px-5 pb-3 pt-4 text-[12.5px] font-medium text-muted ${c.end ? "text-right" : ""}`}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} className="border-b border-line/50 transition-colors last:border-0 hover:bg-canvas/70">
                {columns.map((c, i) => (
                  <td key={c.key} className={`px-5 py-3.5 align-middle ${c.end ? "text-right tabular-nums" : ""} ${c.className || ""}`}>{i === 0 ? way(c, row) : show(c, row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// Fields or details that are rarely needed, folded away.
export function More({ label = "More options", open, children }) {
  return (
    <details open={open} className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-brand-dark [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="text-lg leading-none transition-transform duration-150 group-open:rotate-90">›</span>{label}
      </summary>
      <div className="space-y-4 pb-2 pt-2">{children}</div>
    </details>
  );
}

const Cup = () => (
  <svg aria-hidden viewBox="0 0 96 78" width="92" height="75" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto">
    <ellipse cx="46" cy="70" rx="36" ry="5" className="fill-brand-tint" />
    <path d="M23 35h46v13c0 11-9 18-19 18h-8c-10 0-19-7-19-18z" className="fill-white stroke-brand" />
    <path d="M69 40h4a7.5 7.5 0 0 1 0 15h-5" className="stroke-brand" />
    <path d="M29 42c6 3 11-1 17 1s11 1 17-1" className="stroke-brand/30" />
    <g className="steam stroke-brand/45"><path d="M38 27c0-5 5-5 5-11" /><path d="M50 27c0-5 5-5 5-11" /></g>
  </svg>
);

// A picture, or a quiet cup when there is none or it can't be loaded.
export function Photo({ src, alt = "", className = "h-12 w-12 rounded-xl" }) {
  const [gone, setGone] = useState(false);
  useEffect(() => setGone(false), [src]);
  return src && !gone
    ? <img src={src} alt={alt} loading="lazy" onError={() => setGone(true)} className={`shrink-0 bg-canvas object-cover ${className}`} />
    : <span aria-hidden className={`grid shrink-0 place-items-center bg-brand-tint text-brand/70 ${className}`}><Icon name="cup" size={22} /></span>;
}

// Initials, a name and a line under it: the first column of every list of people.
export const Person = ({ name, note }) => (
  <span className="flex items-center gap-3">
    <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent text-[13px] font-semibold text-brand-dark">
      {String(name || "?").trim().split(/\s+/).slice(0, 2).map((w) => [...w][0]).join("").toUpperCase()}
    </span>
    <span className="min-w-0"><span className="block">{name}</span>{note && <span className="block text-[13px] font-normal text-muted">{note}</span>}</span>
  </span>
);

// The bell at the top of a console: a dot while something waits behind it.
export function BellButton({ count = 0, label, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-label={count ? `${label}, ${count} new` : label}
      className="shadow-soft relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-ink/80 transition-colors duration-150 hover:text-brand">
      <Icon name="bell" size={21} />
      {count > 0 && <span aria-hidden className="bell-dot absolute right-[11px] top-[10px] h-2.5 w-2.5 rounded-full bg-[#E5484D]" />}
    </button>
  );
}

export function Empty({ title, children, action }) {
  return (
    <div className="px-6 py-14 text-center">
      <Cup />
      <p className="mt-4 text-lg font-semibold">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Problem({ error, retry, className = "" }) {
  if (!error) return null;
  const message = typeof error === "string" ? error : error.message;
  const signIn = error?.status === 401;
  return (
    <div role="alert" className={`flex flex-wrap items-center justify-between gap-3 rounded-xl bg-error-tint px-4 py-3 text-sm font-medium text-error ${className}`}>
      <span>{message}</span>
      {signIn ? <a className="font-bold underline" href={typeof window !== "undefined" && window.location.pathname.startsWith("/super") ? "/super/login" : "/admin/login"}>Sign in again</a>
        : retry && <button type="button" onClick={retry} className="font-bold underline">Try again</button>}
    </div>
  );
}

// Grey lines that show up only when something takes longer than a blink, so quick answers don't flash.
export const Loading = ({ what = "Loading" }) => (
  <div role="status" className="waiting space-y-3 px-5 py-8">
    <span className="sr-only">{what}</span>
    {["w-2/5", "w-4/5", "w-3/5"].map((w) => <span key={w} aria-hidden className={`block h-4 rounded-full bg-line ${w}`} />)}
  </div>
);

// First load, a failure, and then the content. Content stays while a later refresh fails.
export function Loaded({ of, children }) {
  if (of.data) return <>{of.error && <Problem error={of.error} retry={of.reload} className="mb-4" />}{children(of.data)}</>;
  if (of.error) return <Problem error={of.error} retry={of.reload} />;
  return <Loading />;
}

// A side panel (or a small box with `small`). The browser's own dialog keeps the focus
// inside, closes on Escape and gives the focus back to the button that opened it.
export function Panel({ open, onClose, title, note, small, children, footer }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}
      className={`bg-white p-0 text-ink shadow-pop backdrop:bg-ink/30 backdrop:backdrop-blur-[2px] ${small
        ? "opens m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl"
        : "slides my-0 ml-auto mr-0 h-dvh max-h-none w-full max-w-lg sm:my-3 sm:mr-3 sm:h-[calc(100dvh-1.5rem)] sm:rounded-3xl"}`}>
      {open && (
        <div className={`flex flex-col ${small ? "max-h-[85dvh]" : "h-full"}`}>
          <div className={`flex justify-between gap-4 px-6 pb-3 pt-5 ${note ? "items-start" : "items-center"}`}>
            <div className="min-w-0"><h2 id={id} className="text-xl leading-snug [overflow-wrap:anywhere]">{title}</h2>{note && <p className="mt-0.5 text-sm text-muted">{note}</p>}</div>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-canvas hover:text-ink"><Icon name="close" size={20} /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-2">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-6 py-4">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

// Asks before something that can't simply be undone. `ask` = { title, text, yes, tone, work }
export function Confirm({ ask, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setError(""); setBusy(false); }, [ask]);
  async function go() {
    setBusy(true); setError("");
    try { await ask.work(); onDone(true); }
    catch (e) { setError(e.message || "That didn't work. Please try again."); setBusy(false); }
  }
  return (
    <Panel small open={!!ask} onClose={() => !busy && onDone(false)} title={ask?.title || ""}
      footer={<><Button tone="plain" disabled={busy} onClick={() => onDone(false)}>Cancel</Button><Button tone={ask?.tone || "main"} busy={busy} onClick={go}>{ask?.yes || "Yes"}</Button></>}>
      <p className="text-sm leading-relaxed">{ask?.text}</p>
      {error && <Problem error={error} className="mt-4" />}
    </Panel>
  );
}

// A short confirmation at the bottom of the screen: `const [note, say] = useNote()`
export function useNote() {
  const [text, setText] = useState("");
  useEffect(() => { if (!text) return; const t = setTimeout(() => setText(""), 5000); return () => clearTimeout(t); }, [text]);
  const node = (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      {text && <p className="fade-up rounded-2xl bg-ink px-5 py-3 text-sm font-medium text-white shadow-pop">{text}</p>}
    </div>
  );
  return [node, setText];
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const area = Object.assign(document.createElement("textarea"), { value: text });
    area.style.cssText = "position:fixed;opacity:0";
    (document.querySelector("dialog[open]") || document.body).append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

// A link made for one person: shown once, to copy or send on WhatsApp.
export function ShareLink({ link, message, phone = "" }) {
  const [copied, setCopied] = useState(false);
  const to = phone.replace(/\D/g, "");
  return (
    <div>
      <p className="select-all rounded-xl bg-canvas px-3 py-3 text-[13px] [overflow-wrap:anywhere]">{link}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={async () => setCopied(await copyText(link))}>{copied ? "Copied" : "Copy link"}</Button>
        <a className={buttonClass("plain")} target="_blank" rel="noreferrer" href={`https://wa.me/${to}?text=${encodeURIComponent(`${message}\n${link}`)}`}>Send on WhatsApp</a>
      </div>
    </div>
  );
}
