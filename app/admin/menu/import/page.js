"use client";

import { useState } from "react";
import { send, useAction } from "@/components/console/api";
import { Button, buttonClass, Card, Check, Empty, Field, LinkButton, More, PageHead, Pill, Problem, Select, Table, Textarea } from "@/components/console/kit";
import { useMe } from "@/components/console/Shell";
import { formatINR } from "@/lib/menu";
import { COLUMNS, FILE, openFile } from "@/modules/menu/rows";
import { line } from "@/modules/menu/rules";

const WHAT = { add: ["good", "New"], update: ["info", "Update"], skip: ["calm", "Leave as it is"] };
const USUAL = COLUMNS.slice(0, 5), RARE = COLUMNS.slice(5);
const count = (n, one = "item") => `${n} ${one}${n === 1 ? "" : "s"}`;

// The words of a file, whatever program wrote it.
async function readFile(file) {
  if (file.size > 4 * FILE.letters) throw new Error("This file is too big. Split it and import one part at a time.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const starts = (...marks) => marks.every((b, i) => bytes[i] === b);
  if (starts(0x50, 0x4b) || starts(0xd0, 0xcf)) throw new Error("This is an Excel workbook. In Excel choose Save as, pick CSV, and bring that file here.");
  if (starts(0xff, 0xfe)) return new TextDecoder("utf-16le").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}

function Choose({ onText }) {
  const [over, setOver] = useState(false);
  const [pasted, setPasted] = useState("");
  const act = useAction();
  const take = (file) => file && act.run(async () => onText(await readFile(file)));
  const drop = {
    onDragOver: (e) => { e.preventDefault(); setOver(true); }, onDragLeave: () => setOver(false),
    onDrop: (e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); },
  };
  return (
    <>
      <div {...drop} className={`sheet px-6 py-16 text-center ${over ? "outline-dashed outline-2 -outline-offset-8 outline-brand" : ""}`}>
        <p className="font-serif text-2xl font-medium">Drop your menu here</p>
        <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted">A CSV file from Excel or Google Sheets, with up to {FILE.rows} items.</p>
        <label className={`${buttonClass()} mt-6 cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand`}>
          Choose a file<input type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={(e) => { take(e.target.files[0]); e.target.value = ""; }} />
        </label>
      </div>
      {act.error && <Problem error={act.error} className="mt-4" />}
      <div className="mt-5 px-1">
        <More label="Paste it instead">
          <Field label="Cells from your spreadsheet" hint="Copy them with the column names on top."><Textarea rows={7} value={pasted} onChange={(e) => setPasted(e.target.value)} /></Field>
          <Button tone="plain" disabled={!pasted.trim()} onClick={() => act.run(async () => onText(pasted))}>Use these cells</Button>
        </More>
        <a href="/api/admin/menu/import/sample" download className="mt-1 inline-flex min-h-11 items-center text-sm font-bold text-brand-dark underline-offset-2 hover:underline">
          Download an example
        </a>
      </div>
    </>
  );
}

function Match({ file, plan, change, branches }) {
  const like = (at) => { const cell = at === null ? "" : line(file.grid[1].cells[at], 70); return cell && `Like “${cell}”`; };
  const column = ({ key, label, needed }) => (
    <Field key={key} label={label} hint={like(plan.mapping[key])}>
      <Select required={needed} value={plan.mapping[key] ?? ""} onChange={(e) => change({ mapping: { ...plan.mapping, [key]: e.target.value === "" ? null : Number(e.target.value) } })}>
        <option value="" disabled={needed}>{needed ? "Choose a column" : "Not in the file"}</option>
        {file.header.map((h, i) => <option key={i} value={i}>{h}</option>)}
      </Select>
    </Field>
  );
  const flip = (id) => change({ branchIds: plan.branchIds.includes(id) ? plan.branchIds.filter((x) => x !== id) : [...plan.branchIds, id] });
  return (
    <Card>
      <div className="space-y-5">
        {USUAL.map(column)}
        <More label="Photos and nutrition">{RARE.map(column)}</More>
        <Field label="Items you already have">
          <Select value={plan.again} onChange={(e) => change({ again: e.target.value })}>
            <option value="update">Update them from the file</option><option value="skip">Leave them as they are</option>
          </Select>
        </Field>
        {branches.length > 1 && (
          <fieldset>
            <legend className="text-sm font-semibold">Sell new items at</legend>
            {branches.map((b) => <Check key={b.id} label={b.name} checked={plan.branchIds.includes(b.id)} onChange={() => flip(b.id)} />)}
          </fieldset>
        )}
      </div>
    </Card>
  );
}

function Checked({ found }) {
  const [most, setMost] = useState(40);
  const columns = [
    {
      key: "name", label: "Item",
      cell: (r) => <><span className="block font-bold">{r.name}</span><span className="block text-[13px] text-muted">{r.category}{r.veg === false ? ", non-veg" : ""}</span></>,
    },
    { key: "what", label: "What happens", cell: (r) => <Pill tone={WHAT[r.what][0]}>{WHAT[r.what][1]}</Pill> },
    { key: "price", label: "Price", end: true, cell: (r) => formatINR(r.price) },
  ];
  return (
    <div className="space-y-6">
      {found.problems.length > 0 && (
        <Card title={`${count(found.problems.length, "row")} left out`} note="Fix them in your file and import it again, or go on without them.">
          <ul className="max-h-56 divide-y divide-line/60 overflow-y-auto text-sm" tabIndex={0} aria-label="Rows with a problem">
            {found.problems.map((p) => (
              <li key={p.row} className="flex gap-4 py-2.5"><span className="w-16 shrink-0 font-bold tabular-nums">Row {p.row}</span><span>{p.text}</span></li>
            ))}
          </ul>
        </Card>
      )}
      {found.rows.length > 0 && <Card flush><Table label="Items in the file" columns={columns} rows={found.rows.slice(0, most)} rowKey={(r) => r.row} /></Card>}
      {found.rows.length > most && <div className="text-center"><Button tone="plain" onClick={() => setMost(found.rows.length)}>Show all {found.rows.length}</Button></div>}
    </div>
  );
}

// Three steps: choose a file, match its columns, check the list. Nothing is saved before the last button.
export default function ImportPage() {
  const { branches } = useMe();
  const [source, setSource] = useState("");
  const [file, setFile] = useState(null);
  const [plan, setPlan] = useState(null);
  const [found, setFound] = useState(null);
  const [done, setDone] = useState(null);
  const act = useAction();

  const open = (text) => {
    const read = openFile(text);
    if (read.problem) throw new Error(read.problem);
    setSource(text); setFile(read);
    setPlan({ mapping: Object.fromEntries(COLUMNS.map((c) => [c.key, read.at[c.key] ?? null])), again: "update", branchIds: branches.map((b) => b.id) });
  };
  const back = () => { act.setError(""); if (found) setFound(null); else setFile(null); };
  const check = () => act.run(async () => {
    if (!plan.branchIds.length && branches.length) throw new Error("Choose at least one outlet.");
    setFound(await send("/api/admin/menu/import/preview", { body: { csv: source, ...plan } }));
  });
  const commit = () => act.run(async () => setDone(await send("/api/admin/menu/import/commit", { body: { id: found.id } })));

  if (done) {
    const title = done.created ? `${count(done.created)} added to your menu` : `${count(done.updated)} updated`;
    const also = [
      done.created && done.updated && `${count(done.updated)} updated`, done.skipped && `${count(done.skipped)} left as they were`,
      done.problems && `${count(done.problems, "row")} not imported`,
    ].filter(Boolean).join(", ");
    return (
      <Card flush className="mx-auto mt-6 max-w-2xl">
        <Empty title={title} action={<LinkButton href="/admin/menu">See the menu</LinkButton>}>{also && `${also}.`}</Empty>
      </Card>
    );
  }
  const ready = found ? found.add + found.update : 0;
  return (
    <div className={`mx-auto ${found ? "max-w-4xl" : "max-w-2xl"}`}>
      <PageHead back={{ href: "/admin/menu", label: "Menu" }} title={found ? "Check the list" : file ? "Match columns" : "Import a menu"}
        note={found ? `${count(found.add, "new item")}, ${count(found.update, "update")}. Nothing is saved yet.`
          : file && `${count(file.count)} in your file. Tell us which column is which.`}>
        {file && <Button tone="plain" disabled={act.busy} onClick={back}>Back</Button>}
        {found
          ? <Button busy={act.busy} busyText="Importing…" disabled={!ready} onClick={commit}>{ready ? `Import ${count(ready)}` : "Nothing to import"}</Button>
          : file && <Button busy={act.busy} busyText="Checking…" disabled={plan.mapping.name === null || plan.mapping.price === null} onClick={check}>Check the list</Button>}
      </PageHead>
      {act.error && <Problem error={act.error} className="mb-5" />}
      {found ? <Checked found={found} /> : file ? <Match file={file} plan={plan} branches={branches} change={(patch) => setPlan((p) => ({ ...p, ...patch }))} /> : <Choose onText={open} />}
    </div>
  );
}
