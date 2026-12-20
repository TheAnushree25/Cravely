"use client";

import { useState } from "react";
import { send, useAction, useApi } from "@/components/console/api";
import { Button, Card, Check, Confirm, Empty, Field, Input, Loaded, PageHead, Panel, Pill, Problem, Table, useNote } from "@/components/console/kit";

const used = (n) => (n === 0 ? "Not used yet" : n === 1 ? "Used once" : `Used ${n.toLocaleString("en-IN")} times`);

function Offer({ offer, onClose, onDone }) {
  const [form, setForm] = useState({ code: "", active: true, ...offer, percent: String(offer?.percent || "") });
  const [ask, setAsk] = useState(null);
  const act = useAction(), old = !!offer?.id, percent = Number(form.percent);
  const submit = (e) => {
    e.preventDefault();
    act.run(async () => {
      const body = { code: form.code, percent: form.percent, active: form.active, ...(old && { seen: { percent: offer.percent, active: offer.active } }) };
      await send(`/api/discounts${old ? `/${offer.id}` : ""}`, { method: old ? "PATCH" : "POST", body });
      onDone(old ? "Offer saved" : "Offer added");
    });
  };
  const remove = () => setAsk({
    title: `Remove ${offer.code}?`, text: "The code stops working. Orders that already used it stay as they are.", yes: "Remove", tone: "danger",
    work: async () => { await send(`/api/discounts/${offer.id}`, { method: "DELETE" }); onDone("Offer removed"); },
  });
  return (
    <>
      <Panel open={!!offer} onClose={onClose} title={old ? offer.code : "Add an offer"} note={old ? used(offer.used) : ""}
        footer={<>{old && <Button tone="quiet" className="mr-auto" onClick={remove}>Remove</Button>}<Button type="submit" form="offer" busy={act.busy}>Save</Button></>}>
        <form id="offer" onSubmit={submit} className="space-y-5">
          {!old && (
            <Field label="Code" hint="Letters and digits. Guests type it at checkout.">
              <Input required autoFocus minLength={3} maxLength={20} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="MONSOON10" value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} />
            </Field>
          )}
          <Field label="Percent off" hint={percent >= 1 && percent <= 100 ? `Takes ₹${Math.round(4 * percent)} off an order of ₹400.` : ""}>
            <Input type="number" inputMode="numeric" min="1" max="100" step="1" required value={form.percent} onChange={(e) => setForm({ ...form, percent: e.target.value })} />
          </Field>
          <Check label="Guests can use it" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          <Problem error={act.error} />
        </form>
      </Panel>
      <Confirm ask={ask} onDone={() => setAsk(null)} />
    </>
  );
}

export default function OffersPage() {
  const offers = useApi("/api/discounts");
  const [offer, setOffer] = useState(null);
  const [note, say] = useNote();
  const add = <Button onClick={() => setOffer({})}>Add an offer</Button>;
  return (
    <>
      <PageHead title="Offers" note="Codes that take a percentage off an order.">{offers.data?.rows.length > 0 && add}</PageHead>
      <Loaded of={offers}>
        {({ rows }) => (
          <Card flush>
            <Table label="Offers" rows={rows} onOpen={setOffer} empty={<Empty title="No offers yet" action={add}>Make a code, then share it on WhatsApp or on a poster.</Empty>}
              columns={[
                { key: "code", label: "Code", cell: (r) => <span className="text-base tracking-wide">{r.code}</span> },
                { key: "percent", label: "Guests save", cell: (r) => `${r.percent}% off` },
                { key: "used", label: "Used", cell: (r) => <span className="text-muted">{used(r.used)}</span> },
                { key: "active", label: "Status", end: true, cell: (r) => <Pill tone={r.active ? "good" : "calm"}>{r.active ? "On" : "Off"}</Pill> },
              ]} />
          </Card>
        )}
      </Loaded>
      <Offer key={offer ? offer.id || "new" : "none"} offer={offer} onClose={() => setOffer(null)} onDone={(words) => { setOffer(null); say(words); offers.reload(); }} />
      {note}
    </>
  );
}
