"use client";

import { useState } from "react";
import { send, useAction, useApi } from "@/components/console/api";
import { Button, Card, Confirm, Empty, Field, Input, Loaded, PageHead, Panel, Person, Pill, Problem, Select, ShareLink, Table, useNote } from "@/components/console/kit";
import { PLATFORM_ROLE_LABEL, PLATFORM_ROLES } from "@/modules/access/rules";
import { ago } from "@/modules/shared/time";

const STATE = { active: ["good", "Active"], invited: ["warn", "Invited"], disabled: ["calm", "Disabled"] };
const ABOUT = {
  owner: "Everything, including this team and the settings.",
  ops: "Runs cafés, leads, support and announcements.",
  support: "Answers support tickets. Can look at cafés and invoices.",
  finance: "Runs billing and plans. Can look at cafés and figures.",
  readonly: "Can look at most pages and change nothing.",
};

const RoleField = ({ value, onChange }) => (
  <Field label="Role" hint={ABOUT[value]}>
    <Select value={value} onChange={(e) => onChange(e.target.value)} required>
      {!value && <option value="">Choose a role</option>}
      {PLATFORM_ROLES.map((r) => <option key={r} value={r}>{PLATFORM_ROLE_LABEL[r]}</option>)}
    </Select>
  </Field>
);

const LinkReady = ({ made }) => (
  <>
    <p className="mb-4 text-sm">Send this link to <strong>{made.name || "them"}</strong>. It works once, for 48 hours, and you won&apos;t see it again.</p>
    <ShareLink link={made.link} message="Here is your sign-in link for the Cravely platform. Please choose a password:" />
  </>
);

function Invite({ open, onClose, onDone }) {
  const [form, setForm] = useState({ name: "", email: "", role: "support" });
  const [made, setMade] = useState(null);
  const act = useAction();
  const set = (key, value) => setForm({ ...form, [key]: value });
  const submit = (e) => { e.preventDefault(); act.run(async () => { setMade(await send("/api/super/team", { body: form })); onDone(); }); };
  return (
    <Panel open={open} onClose={onClose} title={made ? "Invitation ready" : "Invite someone"}
      footer={made ? <Button onClick={onClose}>Done</Button> : <><Button tone="plain" onClick={onClose}>Cancel</Button><Button type="submit" form="invite" busy={act.busy}>Make the invitation</Button></>}>
      {made ? <LinkReady made={made} /> : (
        <form id="invite" onSubmit={submit} className="space-y-5">
          <Field label="Name"><Input value={form.name} onChange={(e) => set("name", e.target.value)} required maxLength={80} autoComplete="off" /></Field>
          <Field label="Email"><Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} required maxLength={190} autoComplete="off" /></Field>
          <RoleField value={form.role} onChange={(role) => set("role", role)} />
          {act.error && <Problem error={act.error} />}
        </form>
      )}
    </Panel>
  );
}

function Member({ row, me, onClose, onDone, say }) {
  const [role, setRole] = useState(row.role || "");
  const [made, setMade] = useState(null);
  const [ask, setAsk] = useState(null);
  const act = useAction();
  const name = row.name || row.email;
  const can = (step) => row.steps.includes(step);
  const call = (path, body) => send(`/api/super/team/${row.id}/${path}`, { body });
  const link = (path) => act.run(async () => { setMade(await call(path)); onDone(); });
  const signOut = {
    title: row.id === me ? "Sign out everywhere?" : `Sign ${name} out everywhere?`, yes: "Sign out",
    text: row.id === me ? "Every device you are signed in on is signed out, this one too." : "They have to sign in again on every device.",
    work: () => call("revoke"), done: `${name} is signed out`,
  };
  const disable = {
    title: `Disable ${name}?`, yes: "Disable", tone: "danger", text: "They are signed out at once and can't come back until you bring them back.",
    work: () => call("deactivate"), done: `${name} is disabled`,
  };
  // Back to the list, where the confirmation can be read.
  const finish = (text) => { onDone(); onClose(); say(text); };
  const save = () => act.run(async () => { await call("role", { role }); finish(`${name} now has the role ${PLATFORM_ROLE_LABEL[role]}`); });

  return (
    <Panel open onClose={onClose} title={name} note={row.name ? row.email : undefined}
      footer={can("role") && role !== (row.role || "") ? <Button busy={act.busy} onClick={save}>Save role</Button> : null}>
      <div className="space-y-6">
        {made && <div className="border-b border-line/60 pb-6"><LinkReady made={made} /></div>}
        {act.error && <Problem error={act.error} />}
        {can("role") && <RoleField value={role} onChange={setRole} />}
        <p className="text-sm text-muted">{row.lastSeenAt ? `Last seen ${ago(row.lastSeenAt)}.` : "Has not signed in yet."}</p>
        <div className="flex flex-wrap gap-2 border-t border-line/60 pt-5">
          {can("link") && <Button tone="plain" busy={act.busy} onClick={() => link("link")}>{row.status === "invited" ? "New invitation link" : "Password reset link"}</Button>}
          {can("signout") && <Button tone="plain" onClick={() => setAsk(signOut)}>Sign out everywhere</Button>}
          {can("enable") && <Button busy={act.busy} onClick={() => link("enable")}>Bring back</Button>}
          {can("disable") && <Button tone="danger" onClick={() => setAsk(disable)}>Disable</Button>}
        </div>
      </div>
      <Confirm ask={ask} onDone={(yes) => { if (yes && row.id === me) window.location.assign("/super/login"); else if (yes) finish(ask.done); else setAsk(null); }} />
    </Panel>
  );
}

export default function TeamPage() {
  const team = useApi("/api/super/team");
  const [adding, setAdding] = useState(0);
  const [openId, setOpenId] = useState(null);
  const [note, say] = useNote();
  const open = team.data?.rows.find((r) => r.id === openId);

  return (
    <div>
      <PageHead title="Team" note="The people who run Cravely.">{team.data && <Button onClick={() => setAdding((n) => Math.abs(n) + 1)}>Invite someone</Button>}</PageHead>
      <Loaded of={team}>{({ rows, me }) => <>
        <Card flush>
          <Table label="Team" rows={rows} onOpen={(r) => setOpenId(r.id)} empty={<Empty title="Nobody here yet" />}
            columns={[
              { key: "name", label: "Name", cell: (r) => <Person name={r.name || r.email} note={r.id === me ? "You" : r.name ? r.email : ""} /> },
              { key: "role", label: "Role", cell: (r) => PLATFORM_ROLE_LABEL[r.role] || <span className="text-error">No role yet</span> },
              { key: "seen", label: "Last seen", cell: (r) => <span className="text-muted">{r.lastSeenAt ? ago(r.lastSeenAt) : "Never"}</span> },
              { key: "state", label: "State", end: true, cell: (r) => <Pill tone={STATE[r.status]?.[0]}>{r.status === "invited" && !r.hasLink ? "Link ran out" : STATE[r.status]?.[1] || r.status}</Pill> },
            ]} />
        </Card>
        {adding !== 0 && <Invite key={Math.abs(adding)} open={adding > 0} onClose={() => setAdding((n) => -Math.abs(n))} onDone={team.reload} />}
        {open && <Member key={`${open.id}:${open.role}`} row={open} me={me} onClose={() => setOpenId(null)} onDone={team.reload} say={say} />}
      </>}</Loaded>
      {note}
    </div>
  );
}
