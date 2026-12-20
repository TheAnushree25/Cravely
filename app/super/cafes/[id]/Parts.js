"use client";

import { useState } from "react";
import { queryString, send, useAction, useApi } from "@/components/console/api";
import { Button, Card, Empty, Field, Input, LinkButton, Loaded, Panel, Person, Pill, Problem, ShareLink, Table } from "@/components/console/kit";
import { formatINR } from "@/lib/menu";
import { CYCLES, fullDay, INVOICE_STATE, overLimit, SUB_STATE } from "@/modules/platform/billingRules";
import { dueText } from "@/modules/platform/supportRules";
import { ago, shortDay, stamp } from "@/modules/shared/time";
import { INVITE_HOURS, STATUS_LABEL } from "@/modules/staff/rules";
import Facts from "../Facts";
import useSave from "../useSave";

// The tabs of one café. Each loads its own part, so the page opens fast and a part that
// somebody may not see is never asked for.
const usePart = (cafe, part) => useApi(`/api/super/tenants/${cafe.id}/${part}`);

const Two = ({ top, under }) => <>{top}{under && <span className="block text-[13px] font-normal text-muted">{under}</span>}</>;
const Quiet = ({ children }) => <span className="text-muted">{children}</span>;

const OUTLET = { open: ["Open", "good"], paused: ["Paused", "warn"], closed: ["Closed", "calm"], archived: ["Archived", "calm"] };
function OutletState({ outlet }) {
  const [label, tone] = OUTLET[outlet.archived ? "archived" : outlet.status] || OUTLET.closed;
  return <Pill tone={tone}>{label}</Pill>;
}

export function Outlets({ cafe }) {
  const outlets = usePart(cafe, "outlets");
  return (
    <Card flush>
      <Loaded of={outlets}>{(data) => (
        <Table label="Outlets" rows={data.rows} empty={<Empty title="No outlets yet" />} columns={[
          { key: "name", label: "Outlet", cell: (b) => <Two top={<span className="font-bold">{b.name}</span>} under={b.address} /> },
          { key: "tables", label: "Tables" },
          { key: "last", label: "Last order", cell: (b) => <Quiet>{b.lastOrderAt ? ago(b.lastOrderAt) : "No orders yet"}</Quiet> },
          { key: "status", label: "State", end: true, cell: (b) => <OutletState outlet={b} /> },
        ]} />
      )}</Loaded>
    </Card>
  );
}

const PERSON = { active: "good", invited: "warn", on_leave: "info", disabled: "calm" };

function Member({ cafe, person, canWrite, onClose, onChanged }) {
  const waiting = person.status === "invited", may = canWrite && person.owner && ["invited", "active"].includes(person.status);
  const [form, setForm] = useState({ name: person.name, email: person.email });
  const [made, setMade] = useState(null);
  const s = useSave();
  const set = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });
  const submit = (e) => {
    e.preventDefault();
    s.save(async () => {
      setMade(await send(`/api/super/tenants/${cafe.id}/owner-link`, { body: { userId: person.id, ...(waiting ? form : {}) } }));
      onChanged();
    });
  };
  return (
    <Panel open onClose={onClose} title={person.name || person.email} note={person.role}
      footer={made ? <Button tone="plain" onClick={onClose}>Done</Button>
        : may && <Button type="submit" form="owner-link" busy={s.busy}>Make a sign-in link</Button>}>
      {made ? (
        <>
          <p className="mb-4 text-[15px]">
            Send this to {made.name}. It works once, for {INVITE_HOURS} hours, and lets them choose a password. You won&apos;t see it again.
          </p>
          <ShareLink link={made.link} message={`Here is your sign-in link for ${cafe.name}. Please choose a password:`} />
        </>
      ) : (
        <form id="owner-link" onSubmit={submit} className="space-y-6">
          <Facts rows={[
            ["Email", person.email], ["Last seen", person.lastSeenAt ? ago(person.lastSeenAt) : "Never"],
            ...(waiting ? [["Sign-in link", person.linkUntil ? `Works until ${stamp(person.linkUntil)}` : "Ran out"]] : []),
          ]} />
          {may && waiting && (
            <>
              <Field label="Name" error={s.at("name")}><Input {...set("name")} required maxLength={80} /></Field>
              <Field label="Email" hint="Correct it here if the link went to the wrong address." error={s.at("email")}>
                <Input type="email" {...set("email")} required maxLength={190} />
              </Field>
            </>
          )}
          {may && !waiting && <p className="text-sm text-muted">Forgot the password? Make a link, so they can choose a new one.</p>}
          {!person.owner && <p className="text-sm text-muted">The café&apos;s owner looks after this account.</p>}
          <Problem error={s.rest} />
        </form>
      )}
    </Panel>
  );
}

export function Team({ cafe, canWrite, onChanged }) {
  const team = usePart(cafe, "team");
  const [open, setOpen] = useState(null);
  const others = team.data?.cashiers;
  return (
    <>
      <Card flush>
        <Loaded of={team}>{(data) => (
          <Table label="Team" rows={data.rows} onOpen={setOpen} empty={<Empty title="Nobody has an account yet" />} columns={[
            { key: "name", label: "Name", cell: (p) => <Person name={p.name || p.email} note={p.name && p.email} /> },
            { key: "role", label: "Role" },
            { key: "seen", label: "Last seen", cell: (p) => <Quiet>{p.lastSeenAt ? ago(p.lastSeenAt) : "Never"}</Quiet> },
            { key: "status", label: "Status", end: true, cell: (p) => <Pill tone={PERSON[p.status]}>{STATUS_LABEL[p.status]}</Pill> },
          ]} />
        )}</Loaded>
      </Card>
      {others > 0 && <p className="mt-4 text-sm text-muted">{others === 1 ? "One cashier works" : `${others} cashiers work`} here as well.</p>}
      {open && (
        <Member key={open.id} cafe={cafe} person={open} canWrite={canWrite} onClose={() => setOpen(null)} onChanged={() => { team.reload(); onChanged(); }} />
      )}
    </>
  );
}

function until({ state, trialEndsAt, cancelledAt, renews }) {
  if (state === "trialing" && trialEndsAt) return `Free until ${fullDay(trialEndsAt)}`;
  if (state === "trial_over" || state === "cancelled") return `Ended on ${fullDay(state === "cancelled" ? cancelledAt : trialEndsAt)}`;
  return renews ? `Renews on ${fullDay(renews)}` : "";
}
const used = (of) => <span className={overLimit(of) ? "text-error" : ""}>{of.limit === null ? `${of.used}, no limit` : `${of.used} of ${of.limit}`}</span>;
// What it costs is for people who see the billing. Everybody else learns how it is billed.
const price = ({ monthly, cycle }) =>
  monthly === undefined ? ["Billed", CYCLES[cycle].label] : ["Price", `${formatINR(monthly)} a month${cycle === "annual" ? ", billed yearly" : ""}`];

export function Plan({ cafe, areas }) {
  const plan = usePart(cafe, "plan"), billing = `/super/billing${queryString({ tab: "subscriptions", open: cafe.id })}`;
  return (
    <Loaded of={plan}>{({ subscription: s, usage, invoices }) => (
      <div className="space-y-6">
        <Card title={usage.plan?.name || "No subscription"} action={areas.billing && <LinkButton tone="quiet" small href={billing}>Open in billing</LinkButton>}>
          {s && (
            <p className="mb-5 flex flex-wrap items-center gap-3 text-[15px]">
              <Pill tone={SUB_STATE[s.state].tone}>{SUB_STATE[s.state].label}</Pill>{until(s)}
            </p>
          )}
          <Facts rows={[...(s ? [price(s)] : []), ["Outlets", used(usage.outlets)], ["People", used(usage.staff)]]} />
        </Card>
        {invoices && (
          <Card title="Invoices" flush>
            <Table label="Invoices" rows={invoices} href={(i) => `/super/billing/invoices/${i.id}`}
              empty={<p className="px-5 pb-6 pt-2 text-sm text-muted">No invoices yet.</p>} columns={[
                { key: "no", label: "Invoice", cell: (i) => <Two top={i.no} under={`${fullDay(i.from)} to ${fullDay(i.to)}`} /> },
                { key: "due", label: "Pay by", cell: (i) => <Quiet>{fullDay(i.dueAt)}</Quiet> },
                { key: "state", label: "Status", cell: (i) => <Pill tone={INVOICE_STATE[i.state].tone}>{INVOICE_STATE[i.state].label}</Pill> },
                { key: "total", label: "Amount", end: true, cell: (i) => <Amount invoice={i} /> },
              ]} />
          </Card>
        )}
      </div>
    )}</Loaded>
  );
}

// What is still open, or the whole amount once it is paid.
const Amount = ({ invoice: { open, total } }) => <Two top={<strong>{formatINR(open || total)}</strong>} under={open > 0 && open < total && `of ${formatINR(total)}`} />;

function TicketState({ ticket }) {
  const { text, tone } = dueText(ticket);
  return <Pill tone={tone}>{text}</Pill>;
}

export function Support({ cafe }) {
  const tickets = usePart(cafe, "support");
  return (
    <Card flush>
      <Loaded of={tickets}>{(data) => (
        <Table label="Support" rows={data.rows} href={(t) => `/super/support/${t.id}`} empty={<Empty title="No questions so far" />} columns={[
          { key: "subject", label: "Question", cell: (t) => <Two top={t.subject} under={`#${t.no}`} /> },
          { key: "opened", label: "Asked", cell: (t) => <Quiet>{shortDay(t.createdAt)}</Quiet> },
          { key: "due", label: "Status", end: true, cell: (t) => <TicketState ticket={t} /> },
        ]} />
      )}</Loaded>
    </Card>
  );
}

export function Activity({ cafe }) {
  const first = usePart(cafe, "activity");
  const [older, setOlder] = useState({ rows: [], next: undefined });
  const act = useAction();
  const next = older.next === undefined ? first.data?.next : older.next;
  const more = () => act.run(async () => {
    const page = await send(`/api/super/tenants/${cafe.id}/activity${queryString({ before: next })}`, { method: "GET" });
    setOlder({ rows: [...older.rows, ...page.rows], next: page.next });
  });
  return (
    <Loaded of={first}>{(data) => (
      <>
        <Card>
          {data.rows.length ? (
            <ul className="divide-y divide-line/60">
              {[...data.rows, ...older.rows].map((r) => (
                <li key={r.id} className="py-3.5 text-[15px] first:pt-0 last:pb-0 [overflow-wrap:anywhere]">
                  <strong>{r.by}</strong> {r.says}<span className="mt-0.5 block text-[13px] text-muted">{stamp(r.at)}</span>
                </li>
              ))}
            </ul>
          ) : <Empty title="Nothing happened yet" />}
        </Card>
        <Problem error={act.error} className="mt-4" />
        {next && <div className="mt-4 text-center"><Button tone="plain" busy={act.busy} onClick={more}>Show older</Button></div>}
      </>
    )}</Loaded>
  );
}
