"use client";

import { Suspense, useState } from "react";
import { queryString, send, useAction, useApi } from "@/components/console/api";
import Icon from "@/components/console/Icon";
import { Button, buttonClass, Card, Confirm, Empty, Field, Input, LinkButton, Loaded, Loading, More, PageHead, Panel, Pill, Problem, Select, Tabs, useNote } from "@/components/console/kit";
import { useMe } from "@/components/console/Shell";
import { MOST_SEATS, MOST_TABLES, nextLabels, sameLabel } from "@/modules/tables/rules";
import { useAddress } from "../analytics/parts";

const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

function printSheet(branchId, tables = []) {
  const address = new URLSearchParams({ branchId });
  for (const t of tables) address.append("id", t.id);
  return `/admin/tables/print?${address}`;
}

function AddTables({ branchId, taken, onClose, onAdded }) {
  const [several, setSeveral] = useState(true);
  const [form, setForm] = useState({ count: "4", label: "", seats: "2" });
  const [made, setMade] = useState(null);
  const act = useAction();
  const text = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });
  const listed = (labels) => (labels.length > 6 ? `${labels[0]} to ${labels.at(-1)}` : labels.join(", "));
  const names = nextLabels(taken, Math.min(MOST_TABLES, Math.max(1, Math.trunc(form.count) || 1)));
  const add = (e) => {
    e.preventDefault();
    act.run(async () => {
      setMade(await send("/api/tables", { body: { branchId, seats: form.seats, ...(several ? { count: form.count } : { label: form.label }) } }));
      onAdded();
    });
  };
  if (made) {
    const one = made.length === 1;
    return (
      <Panel open onClose={onClose} title={`${listed(made.map((t) => t.label))} ${one ? "is" : "are"} ready`}
        footer={<><Button tone="plain" onClick={onClose}>Later</Button><LinkButton href={printSheet(branchId, made)}>Print {one ? "the code" : "the codes"}</LinkButton></>}>
        <p className="text-sm">{one ? "Put the printed code on the table, and guests can order from there." : "Put a printed code on each table, and guests can order from there."}</p>
      </Panel>
    );
  }
  return (
    <Panel open onClose={onClose} title="Add tables"
      footer={<><Button tone="plain" onClick={onClose}>Cancel</Button><Button type="submit" form="tables" busy={act.busy}>{several ? "Add tables" : "Add table"}</Button></>}>
      <form id="tables" onSubmit={add} className="space-y-5">
        <Tabs label="How many" items={[{ id: "several", label: "Several" }, { id: "one", label: "Just one" }]} value={several ? "several" : "one"} onChange={(id) => setSeveral(id === "several")} />
        {several ? <Field key="count" label="How many tables" hint={`They will be called ${listed(names)}.`}><Input type="number" min={1} max={MOST_TABLES} required {...text("count")} /></Field>
          : <Field key="label" label="Name" hint="A number or a place, like T4 or Window."><Input required maxLength={30} autoComplete="off" {...text("label")} /></Field>}
        <Field label={several ? "Seats at each table" : "Seats"}><Input type="number" min={1} max={MOST_SEATS} required {...text("seats")} /></Field>
        {act.error && <Problem error={act.error} />}
      </form>
    </Panel>
  );
}

function TablePanel({ table: t, onClose, onChanged }) {
  const [form, setForm] = useState({ label: t.label, seats: String(t.seats) });
  const [ask, setAsk] = useState(null);
  const act = useAction();
  const url = `/api/tables/${t.id}`, code = `${url}/qr?v=${t.qrVersion}`;
  const change = (body, said) => act.run(async () => { await send(url, { method: "PATCH", body }); await onChanged(said); });
  const text = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });

  return (
    <Panel open onClose={onClose} title={t.label} note={t.branch}
      footer={<Button type="submit" form="table" busy={act.busy} disabled={form.label === t.label && form.seats === String(t.seats)}>Save</Button>}>
      {act.error && <Problem error={act.error} className="mb-5" />}
      {t.active && t.url ? (
        <div className="text-center">
          <img src={code} alt={`The code for ${t.label}`} width={240} height={240} className="mx-auto h-60 w-60" />
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <LinkButton tone="plain" small href={printSheet(t.branchId, [t])}><Icon name="print" size={17} />Print</LinkButton>
            <a className={buttonClass("plain", true)} href={code} download={`${t.label}.svg`}>Download</a>
            <a className={buttonClass("plain", true)} href={t.url} target="_blank" rel="noreferrer">Open as a guest</a>
          </div>
        </div>
      ) : <p className="text-sm">{t.active ? "This table has no code yet. You can make one under More options." : "Out of service. Guests who scan its code are asked to go to the counter."}</p>}

      <form id="table" className="mt-7 grid grid-cols-[minmax(0,1fr)_6.5rem] gap-4" onSubmit={(e) => { e.preventDefault(); change(form, "Table saved"); }}>
        <Field label="Name"><Input required maxLength={30} autoComplete="off" {...text("label")} /></Field>
        <Field label="Seats"><Input type="number" min={1} max={MOST_SEATS} required {...text("seats")} /></Field>
      </form>

      <div className="mt-7 border-t border-line/70 pt-5">
        <div className="flex flex-wrap gap-2">
          {t.active ? <>
            <Button tone="plain" onClick={() => setAsk({
              title: `Clear ${t.label}?`, yes: "Clear table", said: `${t.label} is clear`, work: () => send(url),
              text: "Phones that scanned this table have to scan again. Orders already placed go on as usual, and the printed code keeps working.",
            })}>Clear table</Button>
            <Button tone="plain" onClick={() => setAsk({
              title: `Take ${t.label} out of service?`, yes: "Take out of service", said: `${t.label} is out of service`, work: () => send(url, { method: "PATCH", body: { active: false } }),
              text: "Guests can't order from this table until you put it back. Orders already placed go on as usual.",
            })}>Take out of service</Button>
          </> : <Button tone="plain" busy={act.busy} onClick={() => change({ active: true }, `${t.label} is back in service`)}>Put back in service</Button>}
        </div>
        <More>
          <div className="flex flex-wrap gap-2">
            <Button tone="plain" onClick={() => setAsk({
              title: `Make a new code for ${t.label}?`, yes: "Make a new code", tone: "danger", said: "New code made. Print it for the table.", work: () => send(`${url}/rotate`),
              text: "The code that is printed now stops working at once. Print the new one before the next guests sit down.",
            })}>Make a new code</Button>
            {t.orders === 0 && <Button tone="danger" onClick={() => setAsk({
              title: `Remove ${t.label}?`, yes: "Remove table", tone: "danger", said: `${t.label} is removed`, work: () => send(url, { method: "DELETE" }),
              text: "Nobody has ordered from this table yet, so no records are lost. Its printed code stops working.",
            })}>Remove table</Button>}
          </div>
        </More>
      </div>
      <Confirm ask={ask} onDone={(yes) => { setAsk(null); if (yes) onChanged(ask.said); }} />
    </Panel>
  );
}

const Tile = ({ table: t, onOpen }) => (
  <button type="button" onClick={onOpen} className="sheet flex h-full min-h-36 w-full flex-col items-start p-5 text-left transition-colors duration-150 hover:bg-canvas">
    <span className={`font-serif font-medium leading-tight tracking-tight [overflow-wrap:anywhere] ${t.label.length > 5 ? "text-xl" : "text-[34px]"} ${t.active ? "" : "text-muted"}`}>{t.label}</span>
    <span className="mt-1 text-[13px] text-muted">{count(t.seats, "seat")}</span>
    <span className="mt-auto flex min-h-6 items-end pt-3">{!t.active ? <Pill tone="warn">Out of service</Pill> : t.openOrders > 0 && <Pill tone="brand">{count(t.openOrders, "open order")}</Pill>}</span>
  </button>
);

// One outlet's tables. Someone who comes from the search has the table's name in `wanted`.
function Outlet({ branchId, wanted, onClosed, children }) {
  const tables = useApi(`/api/tables?branchId=${encodeURIComponent(branchId)}`, { every: 60_000 });
  const [openId, setOpenId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [note, say] = useNote();
  const rows = tables.data || [];
  const open = rows.find((t) => (openId ? t.id === openId : wanted && sameLabel(t.label, wanted)));
  const add = <Button onClick={() => setAdding(true)}>Add tables</Button>;
  return (
    <>
      <PageHead title="Tables" note="Guests scan the code on their table to order.">{rows.length > 0 && add}</PageHead>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 empty:hidden">
        {children}
        {rows.some((t) => t.active && t.url) && <LinkButton tone="plain" href={printSheet(branchId)}><Icon name="print" size={18} />Print all codes</LinkButton>}
      </div>
      <Loaded of={tables}>{(list) => list.length ? (
        <ul aria-label="Tables" className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {list.map((t) => <li key={t.id}><Tile table={t} onOpen={() => setOpenId(t.id)} /></li>)}
        </ul>
      ) : <Card><Empty title="No tables yet" action={add}>Each one gets its own code to print.</Empty></Card>}</Loaded>
      {open && <TablePanel key={open.id} table={open} onClose={() => { setOpenId(null); onClosed(); }} onChanged={async (said) => { await tables.reload(); say(said); }} />}
      {adding && <AddTables branchId={branchId} taken={rows.map((t) => t.label)} onClose={() => setAdding(false)} onAdded={tables.reload} />}
      {note}
    </>
  );
}

function Tables() {
  const { branches } = useMe();
  const [fields, set] = useAddress();
  const branchId = fields.branchId || branches[0]?.id;
  if (!branchId) return <><PageHead title="Tables" /><Card><Empty title="You have no outlet yet">Tables belong to an outlet, so there has to be one first.</Empty></Card></>;
  // Changed in the browser alone: going through the router would keep the panel open until the server answers.
  const forget = () => window.history.replaceState(null, "", `/admin/tables${queryString({ ...fields, q: "" })}`);
  return (
    <Outlet key={branchId} branchId={branchId} wanted={fields.q} onClosed={forget}>
      {branches.length > 1 && (
        <Select aria-label="Outlet" value={branchId} onChange={(e) => set({ branchId: e.target.value, q: "" })} className="sm:!w-52">
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
      )}
    </Outlet>
  );
}

export default function TablesPage() {
  return <Suspense fallback={<Loading />}><Tables /></Suspense>;
}
