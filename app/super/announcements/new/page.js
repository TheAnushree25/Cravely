"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { NewsLine } from "@/components/admin/AnnouncementBanner";
import { newKey, queryString, send, useAction, useApi } from "@/components/console/api";
import { Button, Card, Check, Field, Input, Loaded, PageHead, Problem, Select, Tabs, Textarea } from "@/components/console/kit";
import { BODY_MAX, GROUPS, PEOPLE, peopleText, TITLE_MAX } from "@/modules/platform/announcementRules";
import { addDays, todayIst } from "@/modules/shared/time";

const Step = ({ title, children }) => (
  <section className="grid gap-x-8 gap-y-4 p-5 sm:p-7 md:grid-cols-[11rem_minmax(0,1fr)]"><h2 className="text-xl">{title}</h2>{children}</section>
);
const choicesOf = (labels) => Object.entries(labels).map(([id, label]) => ({ id, label }));

function ChosenCafes({ all, chosen, onChange }) {
  const [find, setFind] = useState("");
  const shown = all.filter((c) => c.name.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">Which ones</legend>
      <Input type="search" aria-label="Find a café" placeholder="Find a café" value={find} onChange={(e) => setFind(e.target.value)} />
      <div className="mt-2 max-h-64 divide-y divide-line/60 overflow-y-auto pr-2">
        {shown.map((c) => <Check key={c.id} label={c.name} checked={chosen.includes(c.id)} onChange={() => onChange(chosen.includes(c.id) ? chosen.filter((id) => id !== c.id) : [...chosen, c.id])} />)}
        {!shown.length && <p className="py-4 text-sm text-muted">No café has that name.</p>}
      </div>
    </fieldset>
  );
}

function Form({ plans, cafes }) {
  const router = useRouter(), act = useAction(), key = useRef(null);
  const [form, setForm] = useState({ who: "all", cafes: [], people: "owners", title: "", body: "", when: "now", date: addDays(todayIst(), 1), time: "09:00" });
  // Sending the same thing again after a lost answer must not send it twice, so the request
  // keeps its key until something changes.
  const put = (fields) => { key.current = null; setForm({ ...form, ...fields }); };
  const typed = (field) => (e) => put({ [field]: e.target.value });

  const audience = { who: form.who, people: form.people, cafes: form.cafes.join(",") }, chosen = form.who !== "cafes" || form.cafes.length > 0;
  const counted = useApi(chosen ? `/api/super/announcements/audience${queryString(audience)}` : null);
  const reach = chosen ? counted.data : null;

  const submit = () => act.run(async () => {
    try {
      const { id } = await send("/api/super/announcements", { body: { ...form, ...audience, reach, requestId: (key.current ||= newKey()) } });
      router.push(`/super/announcements?open=${id}`);
    } catch (error) {
      if (error.data?.reach) counted.setData(error.data.reach);
      throw error;
    }
  });

  // Only the button sends. Enter in a field would reach everybody by accident.
  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <Card flush>
        <div className="divide-y divide-line/60">
          <Step title="Who gets it">
            <div className="max-w-xl space-y-4">
              <Field label="Cafés" hint="Suspended cafés are left out.">
                <Select value={form.who} onChange={typed("who")}>
                  <option value="all">All cafés</option>
                  <option value="cafes">Cafés I choose</option>
                  <optgroup label="On a plan">{plans.map((p) => <option key={p.code} value={`plan:${p.code}`}>{p.name}</option>)}</optgroup>
                  <optgroup label="By how they pay">{Object.entries(GROUPS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</optgroup>
                </Select>
              </Field>
              {form.who === "cafes" && <ChosenCafes all={cafes} chosen={form.cafes} onChange={(ids) => put({ cafes: ids })} />}
              <Tabs label="People" value={form.people} onChange={(people) => put({ people })} items={choicesOf(PEOPLE)} />
            </div>
          </Step>
          <Step title="What it says">
            <div className="max-w-xl space-y-4">
              <Field label="Title"><Input required maxLength={TITLE_MAX} value={form.title} onChange={typed("title")} autoComplete="off" /></Field>
              <Field label="Message" hint={`${BODY_MAX - form.body.length} characters left`}><Textarea required rows={3} maxLength={BODY_MAX} value={form.body} onChange={typed("body")} /></Field>
            </div>
            <div className="md:col-span-2">
              <p className="mb-2 text-[13px] text-muted">How cafés see it</p>
              <div inert="" className="overflow-hidden rounded-2xl"><NewsLine title={form.title || "Title"} body={form.body || "Your message"} /></div>
            </div>
          </Step>
          <Step title="When it goes out">
            <div className="max-w-xl space-y-4">
              <Tabs label="When" value={form.when} onChange={(when) => put({ when })} items={choicesOf({ now: "Now", later: "At a time" })} />
              {form.when === "later" && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Day"><Input type="date" required min={todayIst()} value={form.date} onChange={typed("date")} /></Field>
                  <Field label="Time" hint="India time"><Input type="time" required value={form.time} onChange={typed("time")} /></Field>
                </div>
              )}
            </div>
          </Step>
        </div>
      </Card>

      <div className="sticky bottom-0 z-10 -mx-1 bg-canvas px-1 pb-4 pt-3">
        {(act.error || counted.error) && <Problem error={act.error || counted.error} retry={counted.error && counted.reload} className="mb-3" />}
        <div className="sheet flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
          <p role="status" className={`text-sm text-muted ${counted.loading ? "opacity-50" : ""}`}>
            {!chosen ? "Choose at least one café." : !reach ? "Counting…" : !reach.people ? "Nobody would get this."
              : <><strong className="mr-1 font-serif text-xl font-medium text-ink">{peopleText(reach.people)}</strong> in {reach.cafes} café{reach.cafes === 1 ? "" : "s"}</>}
          </p>
          <Button busy={act.busy} disabled={!reach?.people || counted.loading} onClick={(e) => { if (e.currentTarget.form.reportValidity()) submit(); }}>{form.when === "now" ? "Send now" : "Schedule"}</Button>
        </div>
      </div>
    </form>
  );
}

export default function NewAnnouncementPage() {
  const lists = useApi("/api/super/announcements/choices");
  return (
    <>
      <PageHead title="New announcement" back={{ href: "/super/announcements", label: "Announcements" }} />
      <Loaded of={lists}>{(data) => <Form {...data} />}</Loaded>
    </>
  );
}
