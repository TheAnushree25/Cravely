"use client";

import { useMemo, useState } from "react";
import { send, useAction, useApi } from "@/components/console/api";
import { Button, Card, Check, Confirm, Empty, Field, Input, Loaded, PageHead, Panel, Pill, Problem, ShareLink, Table, Tabs, useNote } from "@/components/console/kit";
import { STATUS_LABEL } from "@/modules/staff/rules";
import { ago } from "@/modules/shared/time";

const TONE = { active: "good", invited: "warn", on_leave: "info", disabled: "calm" };
const FILTERS = [["all", "Everyone"], ["active", "Active"], ["invited", "Invited"], ["on_leave", "On leave"], ["disabled", "Deactivated"]];
const outletNames = (row, branches) => {
  if (row.everywhere) return "All outlets";
  const names = row.branchIds.map((id) => branches.find((b) => b.id === id)?.name).filter(Boolean);
  if (row.elsewhere) names.push(`${row.elsewhere} more`);
  return names.join(", ") || "None yet";
};

function Outlets({ branches, value, onChange }) {
  const flip = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <fieldset>
      <legend className="text-sm font-semibold">Works at</legend>
      {branches.map((b) => <Check key={b.id} label={b.name} checked={value.includes(b.id)} onChange={() => flip(b.id)} />)}
    </fieldset>
  );
}

function RoleChoice({ roles, value, onChange }) {
  const about = { cashier: "Takes orders and payments, runs the till and the kitchen screen.", manager: "Also runs outlets, tables, the team's cashiers and approves voids." };
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">Role</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {roles.map((r) => (
          <label key={r} className={`cursor-pointer rounded-xl border p-3 text-sm ${value === r ? "border-brand bg-brand-tint" : "border-line"}`}>
            <span className="flex items-center gap-2 font-bold"><input type="radio" name="role" checked={value === r} onChange={() => onChange(r)} className="h-4 w-4 accent-[rgb(var(--brand))]" />{r === "manager" ? "Manager" : "Cashier"}</span>
            <span className="mt-1 block text-[13px] text-muted">{about[r]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function LinkReady({ made }) {
  return (
    <div>
      <p className="mb-4 text-sm">Send this link to <strong>{made.name || "them"}</strong>. It works once, for 48 hours, and lets them choose a password. You won&apos;t see it again.</p>
      <ShareLink link={made.link} message="Here is your sign-in link for our café. Please choose a password:" />
    </div>
  );
}

function Invite({ data, open, onClose, onDone }) {
  const [form, setForm] = useState({ name: "", email: "", role: "cashier", branchIds: data.branches.length === 1 ? [data.branches[0].id] : [] });
  const [made, setMade] = useState(null);
  const act = useAction();
  const set = (k) => (e) => setForm({ ...form, [k]: e?.target ? e.target.value : e });
  const submit = (e) => { e.preventDefault(); act.run(async () => { setMade(await send("/api/admin/staff", { body: form })); onDone(); }); };
  return (
    <Panel open={open} onClose={onClose} title={made ? "Invitation ready" : "Add to the team"}
      footer={made ? <Button onClick={onClose}>Done</Button> : <><Button tone="plain" onClick={onClose}>Cancel</Button><Button type="submit" form="invite" busy={act.busy} disabled={!form.branchIds.length}>Make the invitation</Button></>}>
      {made ? <LinkReady made={made} /> : (
        <form id="invite" onSubmit={submit} className="space-y-5">
          <Field label="Name"><Input value={form.name} onChange={set("name")} required maxLength={80} autoComplete="off" /></Field>
          <Field label="Email" hint="They sign in with this address."><Input type="email" value={form.email} onChange={set("email")} required maxLength={190} autoComplete="off" /></Field>
          <RoleChoice roles={data.roles} value={form.role} onChange={set("role")} />
          <Outlets branches={data.branches} value={form.branchIds} onChange={set("branchIds")} />
          {act.error && <Problem error={act.error} />}
        </form>
      )}
    </Panel>
  );
}

function Person({ row, data, onClose, onDone, say }) {
  const [role, setRole] = useState(row.role);
  const [branchIds, setBranchIds] = useState(row.branchIds);
  const [made, setMade] = useState(null);
  const [password, setPassword] = useState("");
  const [ask, setAsk] = useState(null);
  const act = useAction();
  const can = (step) => row.steps.includes(step);
  const call = (path, body) => send(`/api/admin/staff/${row.id}/${path}`, { body });
  const change = (path, body, text) => act.run(async () => { await call(path, body); onDone(); say(text); });
  const link = (path) => act.run(async () => { setMade(await call(path)); onDone(); });
  const pin = (body) => act.run(async () => { setMade(await call("pin-reset", body || {})); setPassword(""); onDone(); });
  const mine = row.id === data.me;
  const name = row.name || row.email;
  const moved = branchIds.length && [...branchIds].sort().join() !== [...row.branchIds].sort().join();

  return (
    <Panel open onClose={onClose} title={name} note={`${row.roleLabel} · ${row.email}`}>
      {made?.link && <Card className="mb-5" title="Sign-in link"><LinkReady made={{ ...made, name }} /></Card>}
      {made?.pin && (
        <Card className="mb-5" title="New PIN">
          <p className="text-center font-mono text-4xl font-bold tracking-[.25em]">{made.pin}</p>
          <p className="mt-3 text-sm text-muted">{mine ? "Use it to approve voids and bigger discounts." : `Tell ${name} in person.`} It replaces the old one and isn&apos;t shown again.</p>
        </Card>
      )}
      {act.error && <Problem error={act.error} className="mb-5" />}
      <div className="space-y-6">
        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div><dt className="text-muted">Status</dt><dd className="mt-1"><Pill tone={TONE[row.status]}>{STATUS_LABEL[row.status]}</Pill></dd></div>
          <div><dt className="text-muted">Last seen</dt><dd className="mt-1 font-semibold">{row.lastSeenAt ? ago(row.lastSeenAt) : "Never"}</dd></div>
          <div className="col-span-2"><dt className="text-muted">Works at</dt><dd className="mt-1 font-semibold">{outletNames(row, data.branches)}</dd></div>
        </dl>

        {mine && (
          <form onSubmit={(e) => { e.preventDefault(); pin({ password }); }} className="space-y-3 border-t border-line pt-5">
            <h3 className="font-bold">Your approval PIN</h3>
            <p className="text-sm text-muted">{row.hasPin ? "You have one. Make a new one if you forgot it." : "You need one to approve voids and bigger discounts at the till."}</p>
            <Field label="Your password"><Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
            <Button type="submit" busy={act.busy}>{row.hasPin ? "Make a new PIN" : "Make a PIN"}</Button>
          </form>
        )}

        {can("role") && data.roles.length > 1 && (
          <div className="space-y-3 border-t border-line pt-5">
            <RoleChoice roles={data.roles} value={role} onChange={setRole} />
            {role !== row.role && <Button busy={act.busy} onClick={() => change("role", { role }, `${name} is now a ${role}`)}>Save role</Button>}
          </div>
        )}
        {can("outlets") && (
          <div className="space-y-3 border-t border-line pt-5">
            <Outlets branches={data.branches} value={branchIds} onChange={setBranchIds} />
            {moved ? <Button busy={act.busy} onClick={() => change("outlets", { branchIds }, "Outlets saved")}>Save outlets</Button> : null}
          </div>
        )}

        {!mine && row.steps.length > 0 && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-5">
            {can("link") && <Button tone="plain" busy={act.busy} onClick={() => link("link")}>{row.status === "invited" ? "New invitation link" : "Password reset link"}</Button>}
            {can("pin") && row.role === "manager" && <Button tone="plain" busy={act.busy} onClick={() => pin()}>{row.hasPin ? "Reset PIN" : "Give a PIN"}</Button>}
            {can("leave") && <Button tone="plain" busy={act.busy} onClick={() => change("leave", { onLeave: true }, `${name} is on leave`)}>Put on leave</Button>}
            {can("return") && <Button busy={act.busy} onClick={() => change("leave", { onLeave: false }, `${name} is back`)}>Back from leave</Button>}
            {can("reactivate") && <Button busy={act.busy} onClick={() => link("reactivate")}>Bring back</Button>}
            {can("deactivate") && <Button tone="danger" onClick={() => setAsk({ title: `Deactivate ${name}?`, text: "They are signed out everywhere and can't sign in. Their past work stays in the records, and you can bring them back later.", yes: "Deactivate", tone: "danger", work: () => call("deactivate") })}>Deactivate</Button>}
          </div>
        )}
        {!mine && !row.steps.length && <p className="border-t border-line pt-5 text-sm text-muted">You can see this person, but only the owner can change their account.</p>}
      </div>
      <Confirm ask={ask} onDone={(yes) => { setAsk(null); if (yes) { onDone(); say(`${name} is deactivated`); } }} />
    </Panel>
  );
}

export default function StaffPage() {
  const team = useApi("/api/admin/staff");
  const [filter, setFilter] = useState("all");
  const [find, setFind] = useState("");
  const [adding, setAdding] = useState(0);
  const [openId, setOpenId] = useState(null);
  const [note, say] = useNote();

  const rows = useMemo(() => {
    const q = find.trim().toLowerCase();
    return (team.data?.rows || []).filter((r) => (filter === "all" ? r.status !== "disabled" : r.status === filter) && (!q || `${r.name} ${r.email} ${r.phone}`.toLowerCase().includes(q)));
  }, [team.data, filter, find]);
  const count = (id) => (team.data?.rows || []).filter((r) => (id === "all" ? r.status !== "disabled" : r.status === id)).length;
  const open = team.data?.rows.find((r) => r.id === openId);

  return (
    <div>
      <PageHead title="Team" note="Who works here, what they can do, and where.">
        <Button disabled={!team.data?.branches.length} onClick={() => setAdding((n) => Math.abs(n) + 1)}>Add someone</Button>
      </PageHead>
      <Loaded of={team}>{(data) => <>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Tabs label="Show" value={filter} onChange={setFilter} items={FILTERS.map(([id, label]) => ({ id, label, count: count(id) }))} />
          <Input type="search" aria-label="Find someone" placeholder="Find by name or email" value={find} onChange={(e) => setFind(e.target.value)} className="sm:w-64" />
        </div>
        <Card flush>
          <Table label="Team" rows={rows} onOpen={(r) => setOpenId(r.id)}
            empty={<Empty title={find || filter !== "all" ? "Nobody matches" : "Just you so far"}>{find || filter !== "all" ? "Try another name or view." : "Add your managers and cashiers, so everyone signs in as themselves."}</Empty>}
            columns={[
              { key: "name", label: "Name", cell: (r) => <>{r.name || r.email}{r.id === data.me && <span className="ml-1.5 font-normal text-muted">(you)</span>}</> },
              { key: "role", label: "Role", cell: (r) => r.roleLabel },
              { key: "branches", label: "Works at", cell: (r) => <span className="text-muted">{outletNames(r, data.branches)}</span> },
              { key: "seen", label: "Last seen", cell: (r) => <span className="text-muted">{r.lastSeenAt ? ago(r.lastSeenAt) : "Never"}</span> },
              { key: "status", label: "Status", cell: (r) => <><Pill tone={TONE[r.status]}>{STATUS_LABEL[r.status]}</Pill>{r.status === "invited" && !r.linkUntil && <span className="ml-2 text-[13px] text-error">Link ran out</span>}</> },
            ]} />
        </Card>
        {adding !== 0 && <Invite key={Math.abs(adding)} data={data} open={adding > 0} onClose={() => setAdding((n) => -Math.abs(n))} onDone={team.reload} />}
        {open && <Person key={`${open.id}:${open.role}:${open.branchIds.join()}`} row={open} data={data} onClose={() => setOpenId(null)} onDone={team.reload} say={say} />}
      </>}</Loaded>
      {note}
    </div>
  );
}
