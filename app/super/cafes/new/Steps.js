"use client";

import { Field, Input, More, Select } from "@/components/console/kit";
import { formatINR } from "@/lib/menu";
import { SAMPLE } from "@/modules/menu/rows";
import { CYCLES } from "@/modules/platform/billingRules";
import { darker, MAX_TABLES, MENUS, slugProblem } from "@/modules/platform/cafeRules";
import Facts from "../Facts";

// The questions about a new café. `d` is what has been answered so far, `at(field)` is what
// is wrong with a field.
const typed = (d, set, key) => ({ value: d[key], onChange: (e) => set({ [key]: e.target.value }) });
const swatch = "!h-12 cursor-pointer !p-1.5";

export function Basics({ d, set, options, at }) {
  return (
    <>
      <Field label="Name" error={at("name")}><Input {...typed(d, set, "name")} maxLength={80} autoComplete="off" autoFocus /></Field>
      <Field label="Address, if you know it"><Input {...typed(d, set, "address")} maxLength={160} autoComplete="off" placeholder="Street and city" /></Field>
      <Field label="Plan" error={at("planCode")}>
        <Select {...typed(d, set, "planCode")}>
          {options.plans.map((p) => <option key={p.code} value={p.code}>{p.name}, {formatINR(p.price)} a month</option>)}
        </Select>
      </Field>
      <More open={!!(at("trialDays") || at("tables")) || undefined}>
        <Field label="Billed">
          <Select {...typed(d, set, "cycle")}>{Object.entries(CYCLES).map(([id, c]) => <option key={id} value={id}>{c.label}</option>)}</Select>
        </Field>
        <Field label="Free days to try it" error={at("trialDays")}>
          <Input type="number" inputMode="numeric" min={0} max={90} {...typed(d, set, "trialDays")} />
        </Field>
        <Field label="Tables to start with" hint="The café draws its real floor plan later." error={at("tables")}>
          <Input type="number" inputMode="numeric" min={0} max={MAX_TABLES} {...typed(d, set, "tables")} />
        </Field>
      </More>
    </>
  );
}

const COLOURS = [["Maroon", "#761631"], ["Forest", "#1f5c43"], ["Navy", "#1d3f72"], ["Rust", "#9a3f12"], ["Espresso", "#4b342a"], ["Plum", "#5b2a6e"]];

export function Look({ d, set, at }) {
  const pick = (hex) => set({ brandHex: hex, darkHex: darker(hex) });
  return (
    <>
      <div aria-hidden className="rounded-2xl px-6 py-9 text-white transition-colors duration-150" style={{ background: d.brandHex }}>
        <p className="font-serif text-[30px] leading-tight [overflow-wrap:anywhere]">{d.name}</p>
        <p className="mt-1 text-sm opacity-85">The top of the menu</p>
      </div>
      <div role="group" aria-label="Colours" className="flex flex-wrap gap-3">
        {COLOURS.map(([name, hex]) => (
          <button key={hex} type="button" aria-label={name} title={name} aria-pressed={d.brandHex === hex} onClick={() => pick(hex)} style={{ background: hex }}
            className={`h-11 w-11 rounded-full ring-offset-2 transition-shadow duration-150 hover:ring-2 ${d.brandHex === hex ? "ring-2 ring-ink" : "hover:ring-ink/25"}`} />
        ))}
      </div>
      <Field label="Or the café's own colour" error={at("brandHex")}>
        <Input type="color" value={d.brandHex} onChange={(e) => pick(e.target.value)} className={swatch} />
      </Field>
      <More label="Headings" open={!!at("darkHex") || undefined}>
        <Field label="Colour of the headings" error={at("darkHex")}><Input type="color" {...typed(d, set, "darkHex")} className={swatch} /></Field>
      </More>
    </>
  );
}

const EXAMPLE = `data:text/csv;charset=utf-8,${encodeURIComponent(`\uFEFF${SAMPLE}`)}`;

function FileResult({ file }) {
  const good = file.rows.length, bad = file.problems;
  return (
    <div role="status" className="text-sm">
      {good > 0 && <p className="text-[15px] font-semibold">{good === 1 ? "1 dish" : `${good} dishes`} will be added.</p>}
      {good > 0 && bad.length > 0 && <p className="mt-3 text-muted">{bad.length === 1 ? "One row is" : `${bad.length} rows are`} left out:</p>}
      <ul className="mt-1 space-y-1">{bad.slice(0, 5).map((p) => <li key={p.row}>{p.row > 0 && <strong>Row {p.row}. </strong>}{p.text}</li>)}</ul>
      {bad.length > 5 && <p className="mt-1 text-muted">And {bad.length - 5} more.</p>}
    </div>
  );
}

export function Menu({ d, set, options, file, at }) {
  const read = async (e) => { const [f] = e.target.files; if (f) set({ csv: await f.text(), file: f.name }); };
  const about = (id, m) => (id === "starter" ? `${options.starter} dishes and drinks. The café changes them later.` : m.hint);
  return (
    <>
      <fieldset className="divide-y divide-line/60">
        <legend className="sr-only">How the menu starts</legend>
        {Object.entries(MENUS).map(([id, m]) => (
          <label key={id} className="flex cursor-pointer items-start gap-4 py-4 first:pt-0">
            <input type="radio" name="menu" checked={d.menu === id} onChange={() => set({ menu: id })} className="mt-0.5 h-5 w-5 shrink-0 accent-[rgb(var(--brand))]" />
            <span><span className="block text-[15px] font-bold">{m.label}</span><span className="mt-0.5 block text-sm text-muted">{about(id, m)}</span></span>
          </label>
        ))}
      </fieldset>
      {d.menu === "csv" && (
        <>
          <Field label={d.file ? `File: ${d.file}` : "File"} error={at("menu")}>
            <Input type="file" accept=".csv,text/csv" onChange={read} className="!h-auto py-2.5" />
          </Field>
          {file ? <FileResult file={file} />
            : <a download="menu-example.csv" href={EXAMPLE} className="inline-block text-sm font-semibold text-brand-dark underline">Example file</a>}
        </>
      )}
    </>
  );
}

export function Owner({ d, set, at }) {
  return (
    <>
      <Field label="Name" error={at("ownerName")}><Input {...typed(d, set, "ownerName")} maxLength={80} autoComplete="off" /></Field>
      <Field label="Email" hint="They sign in with this address. At the end you get a link to send them." error={at("ownerEmail")}>
        <Input type="email" {...typed(d, set, "ownerEmail")} maxLength={190} autoComplete="off" />
      </Field>
    </>
  );
}

export function Address({ d, set, options, address, at }) {
  const problem = at("slug") || (d.slug && (slugProblem(d.slug) || address?.problem));
  const says = !d.slug ? "3 to 30 letters, digits or hyphens." : !address ? "Checking…"
    : address.failed ? "It can't be checked right now. It is checked again at the end." : "It's free.";
  return (
    <>
      <p className="font-serif text-[26px] leading-snug text-muted [overflow-wrap:anywhere]">
        <span className="text-ink">{d.slug || "name"}</span>{options.address.after}
      </p>
      <Field label="First part of the address" error={problem}>
        <Input value={d.slug} onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/\s+/g, "-") })}
          maxLength={40} autoComplete="off" autoCapitalize="none" spellCheck={false} />
      </Field>
      <p role="status" className="min-h-5 text-sm text-muted">{problem ? "" : says}</p>
    </>
  );
}

export function Review({ d, options, file, go }) {
  const plan = options.plans.find((p) => p.code === d.planCode);
  const menu = { starter: `Starter menu, ${options.starter} dishes`, csv: `${file?.rows.length} dishes from ${d.file}`, blank: "Empty" }[d.menu];
  const row = (label, step, value) => [label, (
    <span key={label} className="inline-flex flex-wrap items-center justify-end gap-x-3">
      {value}
      <button type="button" aria-label={`Change: ${label}`} onClick={() => go(step)} className="text-[13px] font-bold text-brand-dark underline-offset-2 hover:underline">
        Change
      </button>
    </span>
  )];
  return (
    <Facts rows={[
      row("Café", "basics", d.name), row("Plan", "basics", `${plan?.name}${Number(d.trialDays) ? `, ${d.trialDays} days free` : ""}`),
      row("Colour", "look", <span role="img" aria-label={d.brandHex} className="inline-block h-5 w-5 rounded-full" style={{ background: d.brandHex }} />),
      row("Menu", "menu", menu), row("Owner", "owner", `${d.ownerName}, ${d.ownerEmail}`), row("Web address", "address", `${d.slug}${options.address.after}`),
    ]} />
  );
}
