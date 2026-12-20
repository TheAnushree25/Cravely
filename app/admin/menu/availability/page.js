"use client";

import { Suspense, useState } from "react";
import { queryString, send, useApi } from "@/components/console/api";
import { Button, Card, Empty, Input, Loaded, Loading, PageHead, Photo, Select, Tabs, useNote } from "@/components/console/kit";
import { useCan, useMe } from "@/components/console/Shell";
import { small, useSearchBox, useView } from "@/components/admin/menu/view";
import { BACK } from "@/modules/menu/rules";
import { ago, clock, friendlyDay } from "@/modules/shared/time";

const comesBack = (at) => {
  const day = friendlyDay(at);
  return `Back at ${clock(at)}${day === "Today" ? "" : day === "Tomorrow" ? " tomorrow" : `, ${day}`}`;
};

function Switch({ on, label, ...rest }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} {...rest}
      className={`relative h-9 w-16 shrink-0 rounded-full transition-colors duration-150 ${on ? "bg-green-700" : "bg-ink/50"}`}>
      <span aria-hidden className={`absolute left-1 top-1 h-7 w-7 rounded-full bg-white shadow transition-transform duration-150 ${on ? "translate-x-7" : ""}`} />
    </button>
  );
}

// Until when an item is sold out, who said so, and for some people a way to change the time. The
// list is larger to the finger than it looks, so a row keeps its height when it is switched off.
function Until({ item, onChange }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 text-[13px] leading-6 text-muted">
      {item.mayTime ? (
        <select aria-label={`How long ${item.name} is sold out`} value="now" onChange={(e) => onChange({ soldOut: true, back: e.target.value })}
          className="-my-2 -ml-1 max-w-full cursor-pointer rounded-lg bg-transparent py-2 font-semibold text-brand-dark">
          <option value="now">{item.backAt ? comesBack(item.backAt) : "Until I turn it back on"}</option>
          {BACK.filter(([id]) => id !== "hold" || item.backAt).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      ) : <span className="text-ink/80">{item.backAt ? comesBack(item.backAt) : "Until a manager brings it back"}</span>}
      {item.by && <span>{item.by}, {ago(item.at)}</span>}
    </span>
  );
}

// One item. While it is on sale there is nothing more to read than its name.
function Row({ item, mayBringBack, onChange }) {
  const { soldOut, noStock, waiting } = item;
  return (
    <li className="flex items-center justify-between gap-4 px-5 py-3.5">
      <span className="flex min-w-0 items-center gap-3.5">
        <Photo src={small(item.img)} className={`h-12 w-12 rounded-xl transition-opacity duration-150 ${soldOut || noStock ? "opacity-40" : ""}`} />
        <span className="min-w-0 text-sm">
          <span className="block font-bold [overflow-wrap:anywhere]">{item.name}</span>
          {noStock ? <span className="block text-[13px] leading-6 text-muted">No pieces left in stock</span>
            : soldOut && (waiting ? <span className="block text-[13px] leading-6 text-muted">Sold out</span> : <Until item={item} onChange={onChange} />)}
        </span>
      </span>
      {noStock ? null : soldOut && !mayBringBack ? <span className="shrink-0 text-sm font-bold">Sold out</span>
        : <Switch on={!soldOut} label={`${item.name} is on sale`} onClick={() => onChange({ soldOut: !soldOut })} />}
    </li>
  );
}

function SoldOut() {
  const me = useMe(), mayBringBack = useCan("menu.availability");
  const [view, go] = useView(["q", "show", "branchId"]);
  const search = useSearchBox(view.q, (q) => go({ q }));
  const board = useApi(`/api/admin/menu/availability${queryString({ branchId: view.branchId })}`, { every: 20_000 });
  const [waiting, setWaiting] = useState({}); // what was tapped, shown before the answer is there
  const [note, say] = useNote();

  async function change(item, next) {
    if (waiting[item.id]) return;
    const { branch } = board.data;
    if (next.soldOut !== item.soldOut) setWaiting((w) => ({ ...w, [item.id]: { soldOut: next.soldOut, waiting: true } }));
    try {
      const now = await send("/api/admin/menu/availability", { method: "PATCH", body: { ...next, branchId: branch.id, itemId: item.id, seen: item.seen } });
      board.setData((d) => ({ ...d, items: d.items.map((i) => (i.id === item.id ? now : i)) }));
      if (next.soldOut !== item.soldOut) say(next.soldOut ? `${item.name} is sold out.` : `${item.name} is back on sale.`);
    } catch (e) { say(e.message); }
    board.reload();
    setWaiting(({ [item.id]: _done, ...rest }) => rest);
  }

  return (
    <div className="max-w-3xl">
      <PageHead title="Sold out" note="Switch an item off when it runs out. Guests can't order it until it is back." />
      <Loaded of={board}>{({ branch, items: all }) => {
        const items = all.map((i) => ({ ...i, ...waiting[i.id] }));
        const words = search.value.trim().toLowerCase();
        const out = items.filter((i) => i.soldOut || i.noStock);
        const shown = (view.show === "out" ? out : items).filter((i) => `${i.name} ${i.category}`.toLowerCase().includes(words));
        const groups = [...new Set(shown.map((i) => i.category))];
        const wanted = view.branchId || branch.id; // another outlet was chosen and its list isn't here yet
        return <>
          <div className="mb-7 flex flex-wrap items-center gap-3">
            <div className="min-w-56 flex-1"><Input {...search} aria-label="Find an item" placeholder="Find an item" /></div>
            {me.branches.length > 1 && (
              <div className="w-full sm:w-48">
                <Select aria-label="Outlet" value={wanted} onChange={(e) => go({ branchId: e.target.value })}>
                  {me.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </Select>
              </div>
            )}
            <Tabs label="Show" value={view.show} onChange={(show) => go({ show })} items={[{ id: "", label: "All" }, { id: "out", label: "Sold out", count: out.length }]} />
          </div>
          {wanted !== branch.id ? <Loading /> : !shown.length && (
            <Card flush>
              {!items.length ? <Empty title="Nothing on the menu here yet" />
                : words ? <Empty title="Nothing matches" action={<Button tone="plain" onClick={() => go({ q: "", show: "" })}>Show everything</Button>} />
                : <Empty title="Everything is on sale" />}
            </Card>
          )}
          {wanted === branch.id && groups.map((label) => (
            <section key={label} className="mb-8" aria-label={label}>
              <h2 className="mb-3 text-xl">{label}</h2>
              <ul className="sheet divide-y divide-line/60 overflow-hidden">
                {shown.filter((i) => i.category === label).map((i) => (
                  <Row key={i.id} item={i} mayBringBack={mayBringBack} onChange={(next) => change(i, next)} />
                ))}
              </ul>
            </section>
          ))}
        </>;
      }}</Loaded>
      {note}
    </div>
  );
}

export default function SoldOutPage() {
  return <Suspense fallback={<Loading />}><SoldOut /></Suspense>;
}
