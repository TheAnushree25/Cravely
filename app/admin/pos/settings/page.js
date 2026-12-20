"use client";

import { useEffect, useState } from "react";
import { send, useAction, useApi } from "@/components/console/api";
import { Button, Card, Check, Field, Input, Loaded, More, PageHead, Panel, Problem, Table, Textarea, useNote } from "@/components/console/kit";
import { useCan } from "@/components/console/Shell";

const digits = (v) => v.replace(/\D/g, "").slice(0, 3);

function Cafe({ cafe, locked, onSaved }) {
  const start = () => ({ gstin: cafe.gstin || "", gstRate: String(cafe.gstRate ?? 5), invoicePrefix: cafe.invoicePrefix || "", cashierDiscountMax: String(cafe.cashierDiscountMax ?? 10), kotAutoPrint: !!cafe.kotAutoPrint });
  const [form, setForm] = useState(start);
  const { busy, error, run } = useAction();
  useEffect(() => setForm(start()), [cafe.settingsRev]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const save = (e) => {
    e.preventDefault();
    run(async () => { await send("/api/pos/settings", { method: "PUT", body: { ...form, gstRate: Number(form.gstRate), cashierDiscountMax: Number(form.cashierDiscountMax), rev: cafe.settingsRev } }); onSaved("Saved."); });
  };
  return (
    <Card title="For the whole café">
      <form onSubmit={save}>
        <fieldset disabled={locked} className="space-y-5">
          <Field label="GST number (GSTIN)" hint="Printed on every bill."><Input maxLength={15} autoCapitalize="characters" value={form.gstin} onChange={set("gstin")} /></Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="GST rate (%)" hint="Split into CGST and SGST. Ask your accountant."><Input inputMode="numeric" value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: digits(e.target.value) })} /></Field>
            <Field label="Highest discount for a cashier (%)" hint="Above this, a manager approves with a PIN."><Input inputMode="numeric" value={form.cashierDiscountMax} onChange={(e) => setForm({ ...form, cashierDiscountMax: digits(e.target.value) })} /></Field>
          </div>
          <Check label="Offer the kitchen ticket after each bill" checked={form.kotAutoPrint} onChange={(e) => setForm({ ...form, kotAutoPrint: e.target.checked })} />
          <More><Field label="Bill number prefix" hint="1 to 5 letters or digits, like INV. Numbers start again each year."><Input maxLength={5} autoCapitalize="characters" value={form.invoicePrefix} onChange={set("invoicePrefix")} className="sm:!w-40" /></Field></More>
          {error && <Problem error={error} />}
          {!locked && <Button type="submit" busy={busy}>Save</Button>}
        </fieldset>
      </form>
    </Card>
  );
}

function Outlet({ outlet, locked, onClose, onSaved }) {
  const [form, setForm] = useState({});
  const { busy, error, setError, run } = useAction();
  useEffect(() => { setError(""); if (outlet) setForm({ gstin: outlet.gstin || "", address: outlet.address || "", receiptFooter: outlet.receiptFooter || "", invoicePrefix: outlet.invoicePrefix || "" }); }, [outlet, setError]);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <Panel open={!!outlet} onClose={() => !busy && onClose()} title={outlet?.name || ""} note="What this outlet prints on its bills."
      footer={!locked && <Button busy={busy} onClick={() => run(async () => { await send("/api/pos/settings", { method: "PUT", body: { ...form, branchId: outlet.id, rev: outlet.settingsRev } }); onSaved("Saved."); })}>Save</Button>}>
      <fieldset disabled={locked} className="space-y-5">
        <Field label="Address on the bill"><Textarea rows={3} maxLength={240} value={form.address || ""} onChange={set("address")} /></Field>
        <Field label="Line at the bottom of the bill"><Input maxLength={160} placeholder="See you soon!" value={form.receiptFooter || ""} onChange={set("receiptFooter")} /></Field>
        <Field label="Its own GST number" hint="Only if this outlet is registered separately."><Input maxLength={15} autoCapitalize="characters" value={form.gstin || ""} onChange={set("gstin")} /></Field>
        <More><Field label="Its own bill numbers" hint="A prefix like SK. Empty: it shares the café's numbers."><Input maxLength={5} autoCapitalize="characters" value={form.invoicePrefix || ""} onChange={set("invoicePrefix")} className="sm:!w-40" /></Field></More>
        {error && <Problem error={error} />}
      </fieldset>
    </Panel>
  );
}

export default function TillSettings() {
  const settings = useApi("/api/pos/settings");
  const locked = !useCan("till.settings");
  const [outlet, setOutlet] = useState(null);
  const [note, say] = useNote();
  const saved = (text) => { setOutlet(null); say(text); settings.reload(); };
  return (
    <>
      <PageHead title="Till & tax" note={locked ? "Only the owner can change these." : ""} />
      <Loaded of={settings}>
        {({ cafe, outlets }) => (
          <div className="max-w-3xl space-y-6">
            <Cafe cafe={cafe} locked={locked} onSaved={saved} />
            <Card title="For each outlet" flush>
              <Table label="Outlets" rows={outlets} onOpen={setOutlet} columns={[
                { key: "name", label: "Outlet" },
                { key: "address", label: "Address", phone: false, className: "max-w-[280px] truncate text-muted" },
                { key: "gstin", label: "GST number", cell: (o) => o.gstin || <span className="text-muted">Same as the café</span> },
                { key: "invoicePrefix", label: "Bills", end: true, cell: (o) => o.invoicePrefix || cafe.invoicePrefix || "INV" },
              ]} />
            </Card>
          </div>
        )}
      </Loaded>
      <Outlet outlet={outlet} locked={locked} onClose={() => setOutlet(null)} onSaved={saved} />
      {note}
    </>
  );
}
