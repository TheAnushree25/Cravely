"use client";

import { useEffect, useRef, useState } from "react";

// The charts of both consoles. Every one answers to the mouse, a finger and the arrow
// keys, and can be turned into a table. Empty is not zero: pass null where nothing is known.

// Checked for colour-blind readers in this order, so always take them from the front and
// keep a series' colour when others are filtered away.
export const SERIES = ["#B0284F", "#257DE0", "#C98500", "#0C8F63", "#6A4CE2"];
const GRID = "rgb(var(--line))", MUTED = "rgb(var(--muted))";

const plain = (n) => Number(n).toLocaleString("en-IN");
const short = (n) => {
  for (const [size, unit] of [[1e7, "Cr"], [1e5, "L"], [1e3, "K"]]) if (Math.abs(n) >= Math.max(size, 1e4)) return `${+(n / size).toFixed(1)}${unit}`;
  return plain(n);
};

// Round steps for the axis: 0, 2,000, 4,000 …
export function axisTicks(max, wanted = 4) {
  if (!(max > 0)) return [0];
  const rough = Math.max(max / wanted, 1), unit = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * unit).find((s) => s >= rough);
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const watch = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return [ref, width];
}

// head = ["Day", "Sales"], rows = [["Mon", "₹400"], …]
function Frame({ label, note, head, rows, children }) {
  const [table, setTable] = useState(false);
  return (
    <figure>
      <div className="mb-3 flex items-start justify-between gap-3">
        <figcaption className="text-[13px] text-muted">{note}<span className="sr-only">{label}</span></figcaption>
        <button type="button" onClick={() => setTable(!table)} className="shrink-0 text-[13px] font-semibold text-brand-dark underline-offset-2 hover:underline">{table ? "Show chart" : "Show table"}</button>
      </div>
      {table ? (
        <div className="max-h-80 overflow-auto" tabIndex={0} role="region" aria-label={`${label}, as a table`}>
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-line">{head.map((h, i) => <th key={h} scope="col" className={`py-2 pr-4 text-[13px] font-semibold text-muted ${i ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-line/60 last:border-0">{r.map((c, j) => <td key={j} className={`py-2 pr-4 ${j ? "text-right tabular-nums" : "font-medium"}`}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : children}
    </figure>
  );
}

const Key = ({ color }) => <span aria-hidden="true" className="mr-2 inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />;

// The plot both column and line charts sit in: axis, labels along the bottom, and the
// reading at the pointer.
function Plot({ label, labels, top, height, format, read, draw }) {
  const [ref, width] = useWidth();
  const [at, setAt] = useState(null);
  const steps = axisTicks(top), max = steps.at(-1) || 1;
  const left = 46, bottom = 24, high = height - bottom - 8, wide = Math.max(0, width - left - 4), slot = wide / Math.max(1, labels.length);
  const x = (i) => left + slot * (i + 0.5), y = (v) => 8 + high - (v / max) * high;
  const every = Math.max(1, Math.ceil(labels.length / Math.max(1, Math.floor(wide / 62))));
  const move = (e) => { const box = e.currentTarget.getBoundingClientRect(); const i = Math.floor((e.clientX - box.left - left) / slot); setAt(i >= 0 && i < labels.length ? i : null); };
  const keys = (e) => {
    const to = { ArrowRight: (at ?? -1) + 1, ArrowLeft: (at ?? labels.length) - 1, Home: 0, End: labels.length - 1, Escape: null }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setAt(to === null ? null : Math.min(labels.length - 1, Math.max(0, to)));
  };
  return (
    <div ref={ref} className="relative touch-pan-y rounded-lg" style={{ height }} role="group" tabIndex={0} aria-label={`${label}. Use the arrow keys to read it.`}
      onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={keys} onBlur={() => setAt(null)}>
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true" className="block">
          {steps.map((s) => (
            <g key={s}>
              <line x1={left} x2={width - 4} y1={y(s)} y2={y(s)} stroke={GRID} strokeWidth="1" />
              <text x={left - 8} y={y(s) + 4} textAnchor="end" fontSize="12" fill={MUTED}>{short(s)}</text>
            </g>
          ))}
          {labels.map((l, i) => i % every === 0 && <text key={i} x={x(i)} y={height - 6} textAnchor="middle" fontSize="12" fill={MUTED}>{l}</text>)}
          {draw({ x, y, slot, at, base: y(0), bottom: 8 + high })}
        </svg>
      )}
      {at !== null && width > 0 && (
        <div role="status" className="pointer-events-none absolute top-0 z-10 w-max max-w-[220px] rounded-xl bg-ink px-3 py-2 text-[13px] text-white shadow-pop"
          style={x(at) > width / 2 ? { right: width - x(at) + slot / 2 + 6 } : { left: x(at) + slot / 2 + 6 }}>
          {read(at, format)}
        </div>
      )}
    </div>
  );
}

// One measure over time or by group. data = [{ label, value, note? }]
export function Columns({ label, note, data, format = plain, unit = "Amount", height = 220 }) {
  const values = data.map((d) => d.value).filter((v) => v !== null);
  return (
    <Frame label={label} note={note} head={["", unit]} rows={data.map((d) => [d.label, d.value === null ? "No data" : format(d.value)])}>
      <Plot label={label} labels={data.map((d) => d.label)} top={Math.max(0, ...values)} height={height} format={format}
        read={(i) => <><p className="text-white/75">{data[i].label}</p><p className="font-bold tabular-nums">{data[i].value === null ? "No data" : format(data[i].value)}</p>{data[i].note && <p className="text-white/75">{data[i].note}</p>}</>}
        draw={({ x, y, slot, at, base }) => data.map((d, i) => {
          if (!(d.value > 0)) return null;
          const w = Math.min(24, Math.max(2, slot - 2)), top = Math.min(y(d.value), base - 2), r = Math.min(4, w / 2, base - top);
          return <path key={i} d={`M${x(i) - w / 2},${base} V${top + r} q0,${-r} ${r},${-r} h${w - 2 * r} q${r},0 ${r},${r} V${base} Z`} fill={SERIES[0]} opacity={at === null || at === i ? 1 : 0.45} />;
        })} />
    </Frame>
  );
}

// Up to five lines on the same scale. series = [{ name, values: [number | null] }]
export function Lines({ label, note, labels, series, format = plain, height = 240 }) {
  const all = series.flatMap((s) => s.values).filter((v) => v !== null);
  const path = (values, x, y) => values.map((v, i) => (v === null ? "" : `${i && values[i - 1] !== null ? "L" : "M"}${x(i)},${y(v)}`)).join(" ");
  return (
    <Frame label={label} note={note} head={["", ...series.map((s) => s.name)]} rows={labels.map((l, i) => [l, ...series.map((s) => (s.values[i] === null ? "No data" : format(s.values[i])))])}>
      {series.length > 1 && <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px]">{series.map((s, i) => <li key={s.name} className="flex items-center"><Key color={SERIES[i]} />{s.name}</li>)}</ul>}
      <Plot label={label} labels={labels} top={Math.max(0, ...all)} height={height} format={format}
        read={(i) => <><p className="text-white/75">{labels[i]}</p>{series.map((s, n) => <p key={s.name} className="flex items-center font-bold tabular-nums"><Key color={SERIES[n]} />{series.length > 1 && <span className="mr-1.5 font-medium">{s.name}</span>}{s.values[i] === null ? "No data" : format(s.values[i])}</p>)}</>}
        draw={({ x, y, at, bottom }) => (
          <>
            {at !== null && <line x1={x(at)} x2={x(at)} y1={8} y2={bottom} stroke={MUTED} strokeWidth="1" />}
            {series.map((s, n) => <path key={s.name} d={path(s.values, x, y)} fill="none" stroke={SERIES[n]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
            {series.map((s, n) => s.values.map((v, i) => v !== null && (i === at || (s.values[i - 1] ?? null) === null && (s.values[i + 1] ?? null) === null) && <circle key={`${n}-${i}`} cx={x(i)} cy={y(v)} r="5" fill={SERIES[n]} stroke="#fff" strokeWidth="2" />))}
          </>
        )} />
    </Frame>
  );
}

// A ranking, longest bar first: best sellers, outlets, plans. items = [{ label, value, note? }]
export function Ranking({ label, note, items, format = plain, unit = "Amount" }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <Frame label={label} note={note} head={["", unit]} rows={items.map((i) => [i.label, format(i.value)])}>
      <ul className="space-y-3">
        {items.map((i) => (
          <li key={i.label}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate font-medium">{i.label}{i.note && <span className="ml-2 text-[13px] font-normal text-muted">{i.note}</span>}</span><span className="shrink-0 font-bold tabular-nums">{format(i.value)}</span></div>
            <div className="h-2 rounded-r bg-line/40"><div className="h-2 rounded-r" style={{ width: `${Math.max(1, (i.value / max) * 100)}%`, background: SERIES[0] }} /></div>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

// Parts of one whole, up to five. items = [{ label, value }], always in the same order.
export function Shares({ label, note, items, format = plain, unit = "Amount" }) {
  const total = items.reduce((s, i) => s + i.value, 0);
  const part = (v) => `${total ? Math.round((v / total) * 100) : 0}%`;
  return (
    <Frame label={label} note={note} head={["", unit, "Share"]} rows={items.map((i) => [i.label, format(i.value), part(i.value)])}>
      <div className="flex h-5 gap-0.5 overflow-hidden rounded" aria-hidden="true">
        {total === 0 ? <div className="w-full bg-line/50" /> : items.map((i, n) => i.value > 0 && <div key={i.label} title={`${i.label}: ${format(i.value)} (${part(i.value)})`} style={{ flexGrow: i.value, flexBasis: 0, background: SERIES[n] }} />)}
      </div>
      <ul className="mt-3 space-y-2 text-sm">
        {items.map((i, n) => <li key={i.label} className="flex items-center justify-between gap-3"><span className="flex min-w-0 items-center"><Key color={SERIES[n]} /><span className="truncate">{i.label}</span></span><span className="shrink-0 tabular-nums"><span className="font-bold">{format(i.value)}</span><span className="ml-2 inline-block w-10 text-right text-muted">{part(i.value)}</span></span></li>)}
      </ul>
    </Frame>
  );
}

// How busy each hour of each day is. values[row][col] = number | null
export function Heat({ label, note, rows, cols, values, format = plain }) {
  const [at, setAt] = useState(null);
  const max = Math.max(1, ...values.flat().filter((v) => v !== null));
  const told = at && `${rows[at[0]]}, ${cols[at[1]]}: ${values[at[0]][at[1]] === null ? "no data" : format(values[at[0]][at[1]])}`;
  return (
    <Frame label={label} note={note} head={["", ...cols]} rows={rows.map((r, i) => [r, ...values[i].map((v) => (v === null ? "–" : format(v)))])}>
      <div className="overflow-x-auto" onPointerLeave={() => setAt(null)}>
        <div className="grid min-w-[560px] gap-0.5" style={{ gridTemplateColumns: `44px repeat(${cols.length}, minmax(0, 1fr))` }} role="img" aria-label={`${label}. Show the table to read the numbers.`}>
          {rows.map((r, i) => [
            <span key={r} className="self-center text-[12px] text-muted">{r}</span>,
            ...values[i].map((v, j) => <span key={`${i}-${j}`} onPointerEnter={() => setAt([i, j])} className={`h-7 rounded-[3px] ${at?.[0] === i && at?.[1] === j ? "ring-2 ring-ink" : ""}`}
              style={{ background: v === null ? "transparent" : v === 0 ? "rgb(var(--line) / .45)" : `color-mix(in srgb, ${SERIES[0]} ${Math.round(18 + (v / max) * 82)}%, white)`, boxShadow: v === null ? `inset 0 0 0 1px ${GRID}` : undefined }} />),
          ])}
          <span />
          {cols.map((c, j) => <span key={c} className="truncate text-center text-[11px] text-muted">{j % Math.ceil(cols.length / 9) === 0 ? c : ""}</span>)}
        </div>
      </div>
      <p className="mt-2 min-h-5 text-[13px] font-medium" role="status">{told || <span className="font-normal text-muted">Darker means busier.</span>}</p>
    </Frame>
  );
}
