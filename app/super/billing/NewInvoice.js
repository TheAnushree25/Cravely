"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { newKey, send, useAction, useApi } from "@/components/console/api";
import { Button, Empty, Field, Input, Loaded, More, Panel, Problem, Select } from "@/components/console/kit";
import { formatINR } from "@/lib/menu";
import { fullDay, nextPeriod } from "@/modules/platform/billingRules";
import { todayIst } from "@/modules/shared/time";
import { Lines } from "./Lines";

const names = (cafes) => cafes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>);

function Form({ data, form, put }) {
  const pick = data.cafes.find((c) => c.id === form.tenantId) || data.cafes[0];
  const from = form.from || pick.from;
  const due = data.cafes.filter((c) => c.ready), later = data.cafes.filter((c) => !c.ready);
  const { to } = nextPeriod({ cycle: pick.cycle, since: from });
  return (
    <div className="space-y-5">
      <Field label="Café">
        <Select value={pick.id} onChange={(e) => put({ tenantId: e.target.value, from: "" })}>
          {due.length > 0 && <optgroup label="To bill now">{names(due)}</optgroup>}
          {later.length > 0 && <optgroup label="Already billed">{names(later)}</optgroup>}
        </Select>
      </Field>
      <div className="border-y border-line/60 py-5">
        <p className="mb-4 text-sm text-muted">{fullDay(from)} to {fullDay(to)}</p>
        <Lines lines={pick.lines} tax={pick.tax} taxPct={data.taxPct} total={pick.total} />
      </div>
      <Field label="Pay by"><Input type="date" min={todayIst()} value={form.dueOn || data.dueOn} onChange={(e) => put({ dueOn: e.target.value })} required /></Field>
      <More><Field label="First day of this invoice"><Input type="date" value={from} onChange={(e) => put({ from: e.target.value })} required /></Field></More>
      {data.gstinMissing && <p className="text-[13px] text-muted">Your GSTIN isn&apos;t set, so this won&apos;t be a tax invoice. <Link href="/super/settings" className="font-semibold text-brand-dark underline">Add it in Settings</Link></p>}
      <p className="text-[13px] text-muted">{formatINR(pick.total)} can&apos;t be changed once the invoice is out.</p>
    </div>
  );
}

export default function NewInvoice({ onClose }) {
  const router = useRouter();
  const next = useApi("/api/super/billing/invoices/new");
  const [form, setForm] = useState({ key: newKey() });
  const act = useAction();
  // The same form sent twice makes one invoice, a changed form is a new one.
  const put = (part) => setForm({ ...form, ...part, key: newKey() });
  const submit = (e) => {
    e.preventDefault();
    const pick = next.data.cafes.find((c) => c.id === form.tenantId) || next.data.cafes[0];
    act.run(async () => {
      const made = await send("/api/super/billing/invoices", { body: { tenantId: pick.id, from: form.from || pick.from, dueOn: form.dueOn || next.data.dueOn, key: form.key } });
      router.push(`/super/billing/invoices/${made.id}`);
    });
  };
  const ready = next.data?.cafes.length > 0;
  return (
    <Panel open onClose={onClose} title="New invoice"
      footer={ready && <><Button tone="plain" onClick={onClose}>Cancel</Button><Button type="submit" form="invoice" busy={act.busy}>Issue invoice</Button></>}>
      <Loaded of={next}>{(data) => ready ? (
        <form id="invoice" onSubmit={submit}>
          {act.error && <Problem error={act.error} className="mb-5" />}
          <Form data={data} form={form} put={put} />
        </form>
      ) : <Empty title="Nobody to bill yet">A café shows up here when its trial is over and it starts to pay.</Empty>}</Loaded>
    </Panel>
  );
}
