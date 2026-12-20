"use client";

import { Suspense, useState } from "react";
import { queryString, send, useAction, useApi } from "@/components/console/api";
import { Button, buttonClass, Card, Empty, Field, Loaded, Loading, PageHead, Panel, Person, Problem, Select, Table } from "@/components/console/kit";
import { useMe } from "@/components/console/Shell";
import { stamp, todayIst } from "@/modules/shared/time";
import { Day, useAddress } from "../analytics/parts";

const Choice = ({ all, options, value, onChange, ...rest }) => (
  <Select value={value || ""} onChange={(e) => onChange(e.target.value)} {...rest}>
    <option value="">{all}</option>
    {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
  </Select>
);

function Log({ data, url, clear, filtered, outlets }) {
  // Older pages belong to the list they were asked for; a new filter starts over.
  const [kept, setKept] = useState(null);
  const more = kept?.of === data ? kept : { rows: [], next: data.next };
  const act = useAction();
  const older = () => act.run(async () => {
    const page = await send(`${url}${url.includes("?") ? "&" : "?"}cursor=${more.next}`, { method: "GET" });
    setKept({ of: data, rows: [...more.rows, ...page.rows], next: page.next });
  });
  return (
    <>
      <Card flush>
        <Table label="Activity" rows={[...data.rows, ...more.rows]}
          empty={filtered ? <Empty title="Nothing matches" action={<Button tone="plain" onClick={clear}>Clear the filters</Button>}>Try another day or person.</Empty>
            : <Empty title="Nothing recorded yet">Voids, refunds, price changes and changes to the team show up here.</Empty>}
          columns={[
            { key: "who", label: "Who", cell: (r) => <span className="font-semibold"><Person name={r.who} note={r.role} /></span> },
            { key: "what", label: "What", cell: (r) => <><span className="text-sm font-semibold text-ink">{r.what}</span>{(r.target || r.details) && <span className="mt-0.5 block text-[13px] text-muted">{[r.target, r.details].filter(Boolean).join(" · ")}</span>}</> },
            ...(outlets.length > 1 ? [{ key: "outlet", label: "Where", cell: (r) => <span className="text-muted">{r.outlet || "Whole café"}</span> }] : []),
            { key: "at", label: "When", end: true, cell: (r) => <span className="text-[13px] text-muted">{stamp(r.at)}</span> },
          ]} />
      </Card>
      {act.error && <Problem error={act.error} retry={older} className="mt-4" />}
      {more.next && <div className="mt-5 text-center"><Button tone="plain" busy={act.busy} onClick={older}>Show older</Button></div>}
    </>
  );
}

function Activity() {
  const me = useMe();
  const [fields, set] = useAddress();
  const [panel, setPanel] = useState(false);
  const url = `/api/admin/audit${queryString(fields)}`;
  const log = useApi(url);
  const { people = [], actions = [] } = log.data || {};
  const clear = () => set({ date: "", actorId: "", action: "", branchId: "" });
  const hidden = [fields.action, fields.branchId].filter(Boolean).length, filtered = !!(hidden || fields.date || fields.actorId);
  return (
    <>
      <PageHead title="Activity" note="Who did what, and when.">
        {me.role === "owner" && <a href={`/api/admin/audit${queryString({ ...fields, format: "csv" })}`} download className={buttonClass("plain")}>Download</a>}
      </PageHead>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Choice aria-label="Person" all="Everyone" options={people} value={fields.actorId} onChange={(actorId) => set({ actorId })} className="sm:!w-52" />
        <Day label="Day" value={fields.date || ""} max={todayIst()} onChange={(date) => set({ date })} />
        <Button tone="plain" onClick={() => setPanel(true)}>More filters{hidden ? ` (${hidden})` : ""}</Button>
        {filtered && <Button tone="quiet" onClick={clear}>Clear</Button>}
      </div>
      <Loaded of={log}>{(data) => <Log data={data} url={url} clear={clear} filtered={filtered} outlets={me.branches} />}</Loaded>
      <Panel small open={panel} onClose={() => setPanel(false)} title="More filters" footer={<Button onClick={() => setPanel(false)}>Done</Button>}>
        <div className="space-y-4">
          <Field label="What happened"><Choice all="Anything" options={actions} value={fields.action} onChange={(action) => set({ action })} /></Field>
          {me.branches.length > 1 && <Field label="Outlet"><Choice all={me.everywhere ? "Everywhere" : "All your outlets"} options={me.branches} value={fields.branchId} onChange={(branchId) => set({ branchId })} /></Field>}
        </div>
      </Panel>
    </>
  );
}

export default function ActivityPage() {
  return <Suspense fallback={<Loading />}><Activity /></Suspense>;
}
