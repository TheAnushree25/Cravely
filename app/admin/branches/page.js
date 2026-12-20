"use client";

import Link from "next/link";
import { useState } from "react";
import { send, useAction, useApi } from "@/components/console/api";
import { Button, Card, Empty, Field, Input, Loaded, More, PageHead, Panel, Pill, Problem, Table } from "@/components/console/kit";
import { useCan } from "@/components/console/Shell";
import { outletStatus } from "@/modules/branches/rules";
import { formatPaise } from "@/modules/shared/money";

function AddOutlet({ onClose }) {
  const [form, setForm] = useState({ name: "", address: "", phone: "", code: "" });
  const act = useAction();
  const text = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });
  const add = (e) => {
    e.preventDefault();
    act.run(async () => {
      const { id } = await send("/api/admin/branches", { body: form });
      // A fresh page, because every screen's list of outlets is read once, when the console
      // opens. The button stays busy until then.
      window.location.assign(`/admin/branches/${id}`);
      await new Promise(() => {});
    });
  };
  return (
    <Panel open onClose={onClose} title="Add an outlet" note="It starts closed. Open it when its hours and tables are ready."
      footer={<><Button tone="plain" onClick={onClose}>Cancel</Button><Button type="submit" form="outlet" busy={act.busy}>Add outlet</Button></>}>
      <form id="outlet" onSubmit={add} className="space-y-5">
        <Field label="Name"><Input {...text("name")} required maxLength={80} placeholder="Indiranagar" /></Field>
        <Field label="Address"><Input {...text("address")} maxLength={240} /></Field>
        <Field label="Phone"><Input type="tel" {...text("phone")} maxLength={40} /></Field>
        <More>
          <Field label="Short code" hint="Order numbers start with it, like IND-0042. Leave it empty and we make one from the name."><Input {...text("code")} maxLength={6} className="uppercase" /></Field>
        </More>
        {act.error && <Problem error={act.error} />}
      </form>
    </Panel>
  );
}

export default function OutletsPage() {
  const mayAdd = useCan("branch.create");
  const outlets = useApi("/api/admin/branches?archived=1", { every: 60_000 });
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHead title="Outlets" note="What is open right now, and how today is going.">
        {mayAdd && <Button onClick={() => setAdding(true)}>Add outlet</Button>}
      </PageHead>
      <Loaded of={outlets}>{(rows) => {
        const archived = rows.filter((b) => b.archived);
        return <>
          <Card flush>
            <Table label="Outlets" rows={rows.filter((b) => !b.archived)} href={(b) => `/admin/branches/${b.id}`}
              empty={mayAdd ? <Empty title="No outlets yet">Add the place where your guests order.</Empty> : <Empty title="You have no outlet yet">Ask the owner to add you to one.</Empty>}
              columns={[
                { key: "name", label: "Outlet", cell: (b) => <>{b.name}{b.address && <span className="block text-[13px] font-normal text-muted">{b.address}</span>}</> },
                { key: "status", label: "Status", cell: (b) => { const s = outletStatus(b); return <Pill tone={s.tone}>{s.label}</Pill>; } },
                { key: "openOrders", label: "Open orders" },
                { key: "today", label: "Sales today", end: true, cell: (b) => b.today.orders
                  ? <><span className="font-bold">{formatPaise(b.today.salesPaise)}</span><span className="block text-[13px] text-muted">{b.today.orders} order{b.today.orders === 1 ? "" : "s"}</span></>
                  : <span className="text-muted">None yet</span> },
              ]} />
          </Card>
          {archived.length > 0 && (
            <div className="mt-4">
              <More label={`Archived (${archived.length})`}>
                <ul className="space-y-1">{archived.map((b) => <li key={b.id}><Link href={`/admin/branches/${b.id}`} className="inline-flex min-h-10 items-center text-sm font-semibold underline-offset-2 hover:underline">{b.name}</Link></li>)}</ul>
              </More>
            </div>
          )}
        </>;
      }}</Loaded>
      {adding && <AddOutlet onClose={() => setAdding(false)} />}
    </>
  );
}
