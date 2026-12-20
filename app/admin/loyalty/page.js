"use client";

import { useEffect, useState } from "react";
import { send, useAction, useApi } from "@/components/console/api";
import Icon from "@/components/console/Icon";
import { Button, Card, Check, Confirm, Empty, Field, Input, Loaded, More, PageHead, Panel, Photo, Pill, Problem, Select, Tabs, useNote } from "@/components/console/kit";
import { MOST_TIERS, pointsFor } from "@/modules/loyalty/rules";

const points = (n) => `${Number(n).toLocaleString("en-IN")} ${Number(n) === 1 ? "point" : "points"}`;

// A number to change in the middle of a sentence.
const Amount = (props) => (
  <span className="inline-block w-24 align-middle"><Input type="number" inputMode="numeric" min="0" step="1" required className="text-center font-semibold tabular-nums" {...props} /></span>
);

function Rules({ data, onSaved }) {
  const saved = JSON.stringify({ earnRate: String(data.earnRate), tiers: data.tiers.map((t) => ({ name: t.name, min: String(t.min) })) });
  const [form, setForm] = useState(() => JSON.parse(saved));
  const act = useAction();
  useEffect(() => setForm(JSON.parse(saved)), [saved]);
  const setTiers = (tiers) => setForm({ ...form, tiers });
  const change = (i, part) => setTiers(form.tiers.map((t, j) => (j === i ? { ...t, ...part } : t)));
  const rate = Number(form.earnRate) || 0, last = Number(form.tiers.at(-1).min) || 0;
  const submit = (e) => { e.preventDefault(); act.run(async () => onSaved(await send("/api/loyalty", { method: "PUT", body: { ...form, rev: data.rev } }), "Saved")); };
  return (
    <Card>
      <form onSubmit={submit} className="divide-y divide-line/60">
        <div className="pb-6">
          <p className="text-lg leading-[3rem]">For every ₹100, a guest earns <Amount aria-label="Points for every ₹100" max="100" value={form.earnRate} onChange={(e) => setForm({ ...form, earnRate: e.target.value })} /> points.</p>
          <p className="text-sm text-muted">{rate ? `A bill of ₹350 earns ${points(pointsFor(350, rate))}.` : "At 0, nobody earns points."}</p>
        </div>
        <div className="py-6">
          <h2 className="font-sans text-[15px] font-bold">Tiers</h2>
          <ul className="mt-3 space-y-2">
            {form.tiers.map((t, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="w-40"><Input aria-label={`Name of tier ${i + 1}`} required maxLength={20} value={t.name} onChange={(e) => change(i, { name: e.target.value })} /></span>
                {i === 0 ? <span className="text-muted">for everybody, from the start</span> : (
                  <>
                    <span>from <Amount aria-label={`Points for ${t.name || "this tier"}`} value={t.min} onChange={(e) => change(i, { min: e.target.value })} /> points</span>
                    <button type="button" aria-label={`Remove ${t.name || "this tier"}`} onClick={() => setTiers(form.tiers.filter((_, j) => j !== i))}
                      className="grid h-11 w-11 place-items-center rounded-full text-muted transition-colors hover:bg-canvas hover:text-ink"><Icon name="close" size={18} /></button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {form.tiers.length < MOST_TIERS && <Button tone="quiet" small className="-ml-3 mt-2" onClick={() => setTiers([...form.tiers, { name: "", min: String(last + 500) }])}>Add a tier</Button>}
        </div>
        <div className="pt-5">
          <Problem error={act.error} className="mb-4" />
          <Button type="submit" busy={act.busy} disabled={JSON.stringify(form) === saved}>Save changes</Button>
        </div>
      </form>
    </Card>
  );
}

const Tile = ({ reward: r, onOpen }) => (
  <button type="button" onClick={onOpen} className={`sheet overflow-hidden text-left transition duration-150 hover:shadow-card ${r.active && !r.gone ? "" : "opacity-70"}`}>
    {r.type === "discount"
      ? <span className="grid h-36 w-full place-items-center bg-brand-tint font-serif text-4xl font-medium text-brand-dark">₹{r.amount.toLocaleString("en-IN")} off</span>
      : <Photo src={r.img} className="h-36 w-full" />}
    <span className="flex items-start justify-between gap-3 p-4">
      <span className="min-w-0"><span className="block font-bold [overflow-wrap:anywhere]">{r.title}</span><span className="mt-0.5 block text-sm text-muted">{points(r.cost)}</span></span>
      {r.gone ? <Pill tone="warn">Not on the menu</Pill> : !r.active && <Pill>Off</Pill>}
    </span>
  </button>
);

function Reward({ data, reward, onClose, onSaved }) {
  const [form, setForm] = useState({ type: "freeItem", title: "", itemId: "", active: true, ...reward, cost: String(reward?.cost || ""), amount: String(reward?.amount || "") });
  const [ask, setAsk] = useState(null);
  const act = useAction(), url = `/api/loyalty/rewards${reward?.id ? `/${reward.id}` : ""}`;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const onMenu = data.items.some((i) => i.id === form.itemId);
  const submit = (e) => {
    e.preventDefault();
    act.run(async () => onSaved(await send(url, { method: reward.id ? "PATCH" : "POST", body: { ...form, rev: data.rev } }), "Reward saved"));
  };
  const remove = () => setAsk({
    title: `Remove ${reward.title}?`, text: "Guests can't pick it any more. Orders that already used it stay as they are.", yes: "Remove", tone: "danger",
    work: async () => onSaved(await send(`${url}?rev=${data.rev}`, { method: "DELETE" }), "Reward removed"),
  });
  const spend = data.earnRate > 0 && Number(form.cost) > 0 ? Math.ceil((Number(form.cost) * 100) / data.earnRate) : 0;
  return (
    <>
      <Panel open={!!reward} onClose={onClose} title={reward?.id ? "Change the reward" : "Add a reward"}
        footer={<>{reward?.id && <Button tone="quiet" className="mr-auto" onClick={remove}>Remove</Button>}<Button type="submit" form="reward" busy={act.busy}>Save</Button></>}>
        <form id="reward" onSubmit={submit} className="space-y-5">
          <Tabs label="What the guest gets" value={form.type} onChange={(type) => setForm({ ...form, type })} items={[{ id: "freeItem", label: "A free item" }, { id: "discount", label: "Money off" }]} />
          {form.type === "discount"
            ? <Field label="Rupees off"><Input type="number" inputMode="numeric" min="1" max="10000" step="1" required value={form.amount} onChange={set("amount")} /></Field>
            : (
              <Field label="Item" error={form.itemId && !onMenu ? `${form.itemName || "This item"} isn't on your menu any more. Choose another one, or switch the reward off.` : ""}>
                <Select required={form.active} value={onMenu ? form.itemId : ""} onChange={set("itemId")}>
                  <option value="">Choose from your menu</option>
                  {data.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                </Select>
              </Field>
            )}
          <Field label="Points it costs" hint={spend ? `A guest has them after spending about ₹${spend.toLocaleString("en-IN")}.` : ""}>
            <Input type="number" inputMode="numeric" min="1" max="100000" step="1" required value={form.cost} onChange={set("cost")} />
          </Field>
          <Check label="Guests can pick it" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          <More label="Give it its own name"><Field label="Name" hint="Left empty, we call it by what it is."><Input maxLength={60} value={form.title} onChange={set("title")} /></Field></More>
          <Problem error={act.error} />
        </form>
      </Panel>
      <Confirm ask={ask} onDone={() => setAsk(null)} />
    </>
  );
}

export default function LoyaltyPage() {
  const loyalty = useApi("/api/loyalty");
  const [reward, setReward] = useState(null);
  const [note, say] = useNote();
  const saved = (next, words) => { loyalty.setData(next); setReward(null); say(words); };
  return (
    <>
      <PageHead title="Loyalty" note="How guests earn points, and what they get for them." />
      <Loaded of={loyalty}>
        {(data) => (
          <div className="space-y-10">
            <Rules data={data} onSaved={saved} />
            <section>
              <div className="mb-4 flex items-center justify-between gap-4">
                <h2 className="text-2xl">Rewards</h2>
                <Button tone="plain" onClick={() => setReward({})}>Add a reward</Button>
              </div>
              {data.rewards.length
                ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{data.rewards.map((r) => <Tile key={r.id} reward={r} onOpen={() => setReward(r)} />)}</div>
                : <Card flush><Empty title="No rewards yet">Add one, so guests have something to spend their points on.</Empty></Card>}
            </section>
            <Reward key={reward ? reward.id || "new" : "none"} data={data} reward={reward} onClose={() => setReward(null)} onSaved={saved} />
          </div>
        )}
      </Loaded>
      {note}
    </>
  );
}
