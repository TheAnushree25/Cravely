"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { newKey, queryString, send, useApi, useSettled } from "@/components/console/api";
import { Button, Empty, LinkButton, Loaded, Loading, PageHead, Problem, ShareLink } from "@/components/console/kit";
import { useGrant } from "@/components/console/Shell";
import { readMenuRows } from "@/modules/menu/rows";
import { readNewCafe, suggestSlug } from "@/modules/platform/cafeRules";
import { INVITE_HOURS } from "@/modules/staff/rules";
import useSave from "../useSave";
import { Address, Basics, Look, Menu, Owner, Review } from "./Steps";

const USUAL = { brandHex: "#761631", darkHex: "#4a0e1f" };

// One question at a time. `fields` are the ones a step asks for, so a problem finds its way
// back to the right step.
const STEPS = [
  { id: "basics", label: "Basics", ask: "What is the café called?", fields: ["name", "planCode", "trialDays", "tables"], show: Basics },
  { id: "look", label: "Look", ask: "Which colour is it known for?", fields: ["brandHex", "darkHex"], show: Look, skip: USUAL },
  { id: "menu", label: "Menu", ask: "How does the menu start?", fields: ["menu"], show: Menu, skip: { menu: "blank" } },
  { id: "owner", label: "Owner", ask: "Who runs the café?", fields: ["ownerName", "ownerEmail"], show: Owner },
  { id: "address", label: "Address", ask: "Where do guests find it online?", fields: ["slug"], show: Address },
  { id: "review", label: "Check", ask: "Does this look right?", fields: [], show: Review },
];
const stepOf = (field) => STEPS.findIndex((s) => s.fields.includes(field));

// What has been typed stays in this browser until the café exists, so a reload or a closed
// tab loses nothing. Every lead has its own draft.
const drafts = {
  read: (name) => { try { return JSON.parse(localStorage.getItem(name)) || {}; } catch { return {}; } },
  write: (name, draft) => { try { localStorage.setItem(name, JSON.stringify(draft)); } catch { /* private window or full: then it only lives on this page */ } },
  forget: (name) => { try { localStorage.removeItem(name); } catch { /* as above */ } },
};

function startFrom({ planCode, trialDays, plans, lead }, kept) {
  const draft = {
    name: lead?.cafe || "", address: lead?.city || "", planCode, cycle: "monthly", trialDays: String(trialDays), tables: "6", ...USUAL,
    menu: "starter", csv: "", file: "", ownerName: lead?.name || "", ownerEmail: lead?.email || "", slug: null, key: "", ...kept,
  };
  return plans.some((p) => p.code === draft.planCode) ? draft : { ...draft, planCode };
}

function problemIn(sent, file) {
  if (file && !file.rows.length) return { field: "menu", message: file.problems[0]?.text || "There is no dish in this file." };
  try { readNewCafe(sent); return null; } catch (e) { return { field: e.extra?.field, message: e.message }; }
}

function Progress({ at, reach, go }) {
  return (
    <nav aria-label="Steps" className="mb-6">
      <p className="mb-2 text-[13px] font-semibold text-muted sm:hidden">Step {at + 1} of {STEPS.length}</p>
      <ol className="grid grid-cols-6 gap-1.5 sm:gap-3">
        {STEPS.map((s, i) => (
          <li key={s.id}>
            <button type="button" disabled={i > reach} aria-current={i === at ? "step" : undefined} onClick={() => go(i)}
              className="block w-full pb-3 text-left disabled:cursor-default">
              <span className={`block h-1 rounded-full transition-colors duration-150 ${i <= at ? "bg-brand" : "bg-ink/10"}`} />
              <span className={`sr-only text-[13px] font-semibold sm:not-sr-only sm:!mt-2.5 sm:block ${i === at ? "text-ink" : "text-muted"}`}>{s.label}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Done({ cafe, again }) {
  return (
    <div className="fade-up mx-auto max-w-xl py-4 sm:py-10">
      <div className="text-center">
        <h1 className="text-[38px] leading-[1.1] [overflow-wrap:anywhere] sm:text-[54px]">{cafe.name} is ready</h1>
        <p className="mt-4 text-lg text-muted [overflow-wrap:anywhere]">{cafe.url.replace(/^https?:\/\//, "")}</p>
      </div>
      <section className="sheet mt-10 p-6 sm:p-8">
        {cafe.link ? (
          <>
            <h2 className="text-2xl [overflow-wrap:anywhere]">Now invite {cafe.owner}</h2>
            <p className="mb-5 mt-2 text-[15px] text-muted">
              The link works once, for {INVITE_HOURS} hours, and lets them choose a password. You won&apos;t see it again.
            </p>
            <ShareLink link={cafe.link} message={`${cafe.name} is ready on Cravely. Please choose a password:`} />
          </>
        ) : <p className="text-[15px]">{cafe.owner} has already joined, so there is no link to send.</p>}
      </section>
      <p className="mx-auto mt-8 max-w-md text-center text-sm text-muted">
        Guests can&apos;t order yet. You open the café from its page once everybody is ready.
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <LinkButton tone="plain" href={`/super/cafes/${cafe.id}`}>Go to its page</LinkButton><Button tone="quiet" onClick={again}>Set up another</Button>
      </div>
    </div>
  );
}

function Wizard({ options, stored }) {
  const router = useRouter(), params = useSearchParams();
  const [draft, setDraft] = useState(() => startFrom(options, drafts.read(stored)));
  const [made, setMade] = useState(null);
  const [wrong, setWrong] = useState(null);
  const { save, busy, rest } = useSave();
  const { lead } = options;

  // The address follows the name until somebody types another one.
  const sent = { ...draft, slug: draft.slug ?? suggestSlug(draft.name), csv: draft.menu === "csv" ? draft.csv : "", leadId: lead?.id };
  const file = useMemo(() => (draft.menu === "csv" && draft.csv ? readMenuRows(draft.csv) : null), [draft.menu, draft.csv]);
  const problem = problemIn(sent, file);
  const reach = problem ? Math.max(0, stepOf(problem.field)) : STEPS.length - 1;
  const at = Math.max(0, Math.min(reach, STEPS.findIndex((s) => s.id === params.get("step"))));
  const step = STEPS[at];

  const slug = useSettled(sent.slug);
  const asked = useApi(step.id === "address" && slug ? `/api/super/tenants/preview${queryString({ slug })}` : null);
  const address = asked.data?.slug === sent.slug ? asked.data : asked.error ? { failed: true } : null; // only the answer for what is typed right now

  const keep = (next) => { setDraft(next); drafts.write(stored, next); };
  // A changed form is a new request, so the next attempt gets a new retry key.
  const set = (change) => { setWrong(null); keep({ ...draft, ...change, key: "" }); };
  const go = (i) => { setWrong(null); router.push(`/super/cafes/new${queryString({ lead: lead?.id, step: STEPS[i].id })}`, { scroll: false }); };

  const heading = useRef(null), shown = useRef(step.id);
  useEffect(() => { if (shown.current !== step.id) { shown.current = step.id; heading.current?.focus(); } }, [step.id]);

  const create = () => save(async () => {
    const key = draft.key || newKey();
    keep({ ...draft, key });
    try {
      setMade(await send("/api/super/tenants", { body: { ...sent, key } }));
      drafts.forget(stored);
    } catch (e) {
      const back = stepOf(e.data?.field);
      if (back >= 0) { go(back); setWrong({ field: e.data.field, message: e.message }); }
      throw e;
    }
  });
  const next = (e) => {
    e.preventDefault();
    if (step.id === "review") create();
    else if (problem && reach === at) setWrong(problem);
    else if (step.id === "address" && address?.problem) setWrong({ field: "slug", message: address.problem });
    else go(at + 1);
  };
  const again = () => { setMade(null); setDraft(startFrom({ ...options, lead: null }, {})); router.replace("/super/cafes/new"); };

  if (made) return <Done cafe={made} again={again} />;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHead title="New café" back={lead ? { href: `/super/leads?lead=${lead.id}`, label: "Lead" } : { href: "/super/cafes", label: "Cafés" }} />
      <Progress at={at} reach={reach} go={go} />
      <form onSubmit={next} noValidate className="sheet p-6 sm:p-8">
        <h2 ref={heading} tabIndex={-1} className="mb-6 text-[26px] leading-snug outline-none">{step.ask}</h2>
        <div className="space-y-5">
          <step.show d={sent} set={set} options={options} file={file} address={address}
            go={(id) => go(STEPS.findIndex((s) => s.id === id))} at={(name) => (wrong?.field === name ? wrong.message : "")} />
          {step.id === "review" && <Problem error={rest} />}
        </div>
        <div className="mt-8 flex items-center gap-2">
          {at > 0 && <Button tone="quiet" className="-ml-4" disabled={busy} onClick={() => go(at - 1)}>Back</Button>}
          <span className="grow" />
          {step.skip && <Button tone="quiet" onClick={() => { set(step.skip); go(at + 1); }}>Skip</Button>}
          <Button type="submit" busy={busy} busyText="Setting up…">{step.id === "review" ? "Set up the café" : "Next"}</Button>
        </div>
      </form>
    </div>
  );
}

function NewCafe() {
  const lead = useSearchParams().get("lead") || "", may = useGrant("cafes", true);
  const options = useApi(may ? `/api/super/tenants/options${queryString({ lead })}` : null);
  if (!may) return <Empty title="Your role can't set up cafés" action={<LinkButton tone="plain" href="/super/cafes">Back to the cafés</LinkButton>} />;
  return (
    <Loaded of={options}>{(o) => {
      const to = (href, label) => <LinkButton href={href}>{label}</LinkButton>;
      if (!o.plans.length) return <Empty title="There is no plan yet" action={to("/super/plans", "Go to the plans")}>A café needs one to begin with.</Empty>;
      if (o.lead?.stage === "won") return <Empty title="This lead already has a café" action={to(`/super/cafes/${o.lead.tenantId}`, "Open the café")} />;
      if (o.lead?.stage === "lost") {
        return <Empty title="This lead is marked as lost" action={to(`/super/leads?lead=${o.lead.id}`, "Go to the lead")}>Open it again first.</Empty>;
      }
      const stored = `cravely.new-cafe${o.lead ? `.${o.lead.id}` : ""}`;
      return <Wizard key={stored} options={o} stored={stored} />;
    }}</Loaded>
  );
}

export default function NewCafePage() {
  return <Suspense fallback={<Loading />}><NewCafe /></Suspense>;
}
