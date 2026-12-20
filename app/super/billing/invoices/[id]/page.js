"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { newKey, send, useAction, useApi } from "@/components/console/api";
import { Button, buttonClass, Field, Input, Loaded, PageHead, Panel, Problem, Select, Textarea, useNote } from "@/components/console/kit";
import { useGrant } from "@/components/console/Shell";
import { formatINR } from "@/lib/menu";
import { fullDay, methodLabel, METHODS } from "@/modules/platform/billingRules";
import { ago, todayIst } from "@/modules/shared/time";
import { Lines } from "../../Lines";

const REFERENCE = { upi: "UPI reference", bank: "Bank reference (UTR)", card: "Card reference", cash: "Receipt number", cheque: "Cheque number" };

function Payment({ invoice: i, onClose, onDone }) {
  const [form, setForm] = useState({ amount: i.open, method: "upi", reference: "", paidOn: todayIst(), key: newKey() });
  const act = useAction();
  // The same form sent twice counts once, a changed form is another payment.
  const typed = (name) => ({ value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value, key: newKey() }) });
  const submit = (e) => {
    e.preventDefault();
    act.run(async () => {
      const now = await send("/api/super/billing/payments", { body: { ...form, invoiceId: i.id } });
      onDone(now.again ? "This payment was already here" : now.open ? `Saved. ${formatINR(now.open)} is still open` : "Saved. This invoice is paid");
    });
  };
  return (
    <Panel open onClose={onClose} title="Record a payment" note={`${formatINR(i.open)} is open on ${i.no}`}
      footer={<><Button tone="plain" onClick={onClose}>Cancel</Button><Button type="submit" form="payment" busy={act.busy}>Save payment</Button></>}>
      <form id="payment" onSubmit={submit} className="space-y-5">
        {act.error && <Problem error={act.error} />}
        <Field label="Amount"><Input inputMode="numeric" {...typed("amount")} required /></Field>
        <Field label="Paid by"><Select {...typed("method")}>{Object.entries(METHODS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</Select></Field>
        <Field label={REFERENCE[form.method]} hint={form.method === "cash" ? "If there is one." : undefined}><Input maxLength={80} autoComplete="off" {...typed("reference")} required={form.method !== "cash"} /></Field>
        <Field label="Paid on"><Input type="date" max={todayIst()} {...typed("paidOn")} required /></Field>
      </form>
    </Panel>
  );
}

function Void({ invoice: i, onClose, onDone }) {
  const [reason, setReason] = useState("");
  const act = useAction();
  const submit = (e) => { e.preventDefault(); act.run(async () => { await send(`/api/super/billing/invoices/${i.id}/void`, { body: { reason } }); onDone(`${i.no} is void`); }); };
  return (
    <Panel small open onClose={onClose} title={`Make ${i.no} void?`}
      footer={<><Button tone="plain" onClick={onClose}>Cancel</Button><Button type="submit" form="void" tone="danger" busy={act.busy}>Make it void</Button></>}>
      <form id="void" onSubmit={submit} className="space-y-4">
        <p className="text-sm leading-relaxed">{i.cafe} doesn&apos;t have to pay it any more. The number stays in your books, and this can&apos;t be undone.</p>
        {act.error && <Problem error={act.error} />}
        <Field label="Why"><Textarea rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} required /></Field>
      </form>
    </Panel>
  );
}

// The two facts the page is about: how much, and until when.
function facts(i) {
  if (i.state === "void") return { much: ["Still to pay", 0, "This invoice is void"], when: ["Void since", i.voidedAt, i.voidReason] };
  if (i.state === "paid") return { much: ["Paid in full", i.total], when: ["Last payment", i.payments.at(-1)?.paidAt] };
  return { much: ["Still to pay", i.open, i.open < i.total && `of ${formatINR(i.total)}`], when: ["Pay by", i.dueAt, i.state === "overdue" && `Due ${ago(i.dueAt)}`] };
}

function Facts({ invoice: i }) {
  const { much: [label, amount, part], when: [what, day, more] } = facts(i), late = i.state === "overdue" ? "text-error" : "";
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
      <div>
        <p className="text-[13px] font-semibold text-muted">{label}</p>
        <p className={`mt-2 font-serif text-[46px] font-medium leading-none tracking-tight tabular-nums ${late}`}>{formatINR(amount)}</p>
        {part && <p className="mt-2 text-sm text-muted">{part}</p>}
      </div>
      {day && (
        <div className="sm:text-right">
          <p className="text-[13px] font-semibold text-muted">{what}</p>
          <p className={`mt-2 font-serif text-2xl font-medium leading-none ${late}`}>{fullDay(day)}</p>
          {more && <p className={`mt-2 max-w-xs text-sm ${late || "text-muted"}`}>{more}</p>}
        </div>
      )}
    </div>
  );
}

const Note = ({ title, children }) => <div><h2 className="font-sans text-[13px] font-semibold text-muted">{title}</h2><div className="mt-1 whitespace-pre-line leading-relaxed">{children}</div></div>;
const Party = ({ title, who }) => <Note title={title}><strong>{who.name}</strong>{who.address && `\n${who.address}`}{who.gstin && `\nGSTIN ${who.gstin}`}</Note>;

function Invoice({ invoice: i, reload }) {
  const canWrite = useGrant("billing", true);
  const [doing, setDoing] = useState(null);
  const [note, say] = useNote();
  const close = () => setDoing(null);
  const done = (words) => { close(); reload(); say(words); };
  return (
    <>
      <PageHead title={i.no} note={i.cafe} back={{ href: "/super/billing", label: "Billing" }}>
        {canWrite && i.open > 0 && <Button onClick={() => setDoing("pay")}>Record a payment</Button>}
      </PageHead>
      <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_250px]">
        <section className="sheet p-6 sm:p-8">
          <Facts invoice={i} />
          <div className="mt-8 border-t border-line/60 pt-6">
            <p className="mb-4 text-sm text-muted">{fullDay(i.from)} to {fullDay(i.to)}, issued {fullDay(i.issuedAt)}</p>
            <Lines lines={i.lines} tax={i.tax} taxPct={i.taxPct} total={i.total} />
          </div>
          {i.payments.length > 0 && (
            <ul className="mt-6 divide-y divide-line/60 border-t border-line/60 text-sm">
              {i.payments.map((p) => (
                <li key={p.id} className="flex justify-between gap-4 py-3.5 last:pb-0">
                  <span>{methodLabel(p.method)} on {fullDay(p.paidAt)}<span className="block text-[13px] text-muted [overflow-wrap:anywhere]">{[p.reference, p.by].filter(Boolean).join(", ")}</span></span>
                  <span className="tabular-nums">{formatINR(p.amount)} paid</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside className="space-y-6 px-1 text-sm">
          <a href={`/api/super/billing/invoices/${i.id}/pdf`} download className={`${buttonClass("plain")} w-full`}>Download PDF</a>
          <Party title="Billed to" who={i.billTo} />
          <Party title="From" who={i.issuer} />
          {i.instructions && <Note title="How to pay">{i.instructions}</Note>}
          {canWrite && i.open > 0 && !i.payments.length && <Button tone="quiet" small className="-ml-3" onClick={() => setDoing("void")}>Make it void</Button>}
        </aside>
      </div>
      {doing === "pay" && <Payment invoice={i} onClose={close} onDone={done} />}
      {doing === "void" && <Void invoice={i} onClose={close} onDone={done} />}
      {note}
    </>
  );
}

export default function InvoicePage() {
  const { id } = useParams();
  const invoice = useApi(`/api/super/billing/invoices/${encodeURIComponent(id)}`);
  return (
    <>
      {!invoice.data && <PageHead title="Invoice" back={{ href: "/super/billing", label: "Billing" }} />}
      <Loaded of={invoice}>{(data) => <Invoice invoice={data} reload={invoice.reload} />}</Loaded>
    </>
  );
}
