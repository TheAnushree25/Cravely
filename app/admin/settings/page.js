"use client";

import { useApi } from "@/components/console/api";
import { Card, Check, Field, Input, Loaded, More, PageHead, useNote } from "@/components/console/kit";
import { useMe } from "@/components/console/Shell";
import { SaveBar, useForm } from "./form";

const read = ({ rev, ...fields }) => fields;

function Settings({ data, onSaved, onLatest }) {
  const { cafe } = useMe();
  const f = useForm(data, read, { url: "/api/admin/settings", onSaved });
  const { form } = f;
  return (
    <form onSubmit={f.submit} className="max-w-2xl space-y-6">
      <Card title="Your café">
        <div className="space-y-4">
          <Field label="Name" hint="Guests see it on the menu and on bills."><Input {...f.text("storeName")} required maxLength={80} /></Field>
          <Field label="Phone"><Input type="tel" {...f.text("contactPhone")} maxLength={40} /></Field>
          <Field label="Email"><Input type="email" {...f.text("contactEmail")} maxLength={190} /></Field>
          <Field label="Address"><Input {...f.text("address")} maxLength={240} /></Field>
          <More label="Food licence">
            <Field label="FSSAI number" hint="14 digits. Guests see it on every item."><Input inputMode="numeric" {...f.text("fssaiLicense")} maxLength={20} /></Field>
          </More>
        </div>
      </Card>

      <Card title="Ordering">
        <Check label="Orders to the table" {...f.tick("dineInOn")} />
        <Check label="Scan to order" hint="When this is off, a table's code only opens the menu." {...f.tick("qrOn")} checked={form.dineInOn && form.qrOn} disabled={!form.dineInOn} />
        <Check label="Pickup orders" {...f.tick("pickupOn")} />
        {!form.dineInOn && !form.pickupOn && <p className="pb-2 text-[13px] font-medium text-error">With both off, guests can look at the menu but not order.</p>}
        <More label="Limits">
          <Field label="Most of one item in an order" hint="1 to 20"><Input type="number" min={1} max={20} required {...f.text("cartMaxQty")} className="sm:w-40" /></Field>
          {cafe.pos && <Field label="Discount a cashier may give, in percent" hint="Above this a manager has to approve."><Input type="number" min={0} max={100} required {...f.text("cashierDiscountMax")} className="sm:w-40" /></Field>}
        </More>
      </Card>

      <Card title="AI help">
        <Check label="Help guests choose" hint="They can ask what to order." {...f.tick("aiAssistant")} />
        <Check label="Food facts" hint="Ingredients, allergens and nutrition on each item." {...f.tick("aiCards")} />
        <Check label="Suggestions in the bag" hint="Shows what goes well with the order." {...f.tick("aiUpsell")} />
        <More label="For your team">
          <div>
            <Check label="Write menu descriptions" {...f.tick("aiCopyOn")} />
            <Check label="Make menu pictures" {...f.tick("aiImagesOn")} />
          </div>
        </More>
      </Card>

      <Card title="Shared photos">
        <Check label="Give points for sharing" hint="Guests post a photo and send you the link. You approve it first." {...f.tick("shareEnabled")} />
        {form.shareEnabled && <Field label="Points for each photo" className="mt-2"><Input type="number" min={1} max={1000} required {...f.text("sharePoints")} className="sm:w-40" /></Field>}
      </Card>

      <SaveBar form={f} onLatest={onLatest} />
    </form>
  );
}

export default function SettingsPage() {
  const settings = useApi("/api/admin/settings");
  const [note, say] = useNote();
  return (
    <>
      <PageHead title="Settings" note="These count for the whole café. Every outlet also has a few of its own." />
      <Loaded of={settings}>{(data) => <Settings data={data} onLatest={settings.reload} onSaved={(next) => { settings.setData(next); say("Settings saved"); }} />}</Loaded>
      {note}
    </>
  );
}
