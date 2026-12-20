"use client";

import { useApi } from "@/components/console/api";
import { Card, Empty, LinkButton, Loaded, More, PageHead, Pill, Table } from "@/components/console/kit";
import { formatINR } from "@/lib/menu";
import { fullDay, INVOICE_STATE, nextStep, outletsText, peopleText, SUB_STATE } from "@/modules/platform/billingRules";
import Usage from "./Usage";

const WRITE = { trial_over: ". Write to us to keep this plan.", cancelled: ". Write to us to start again." };

const Amount = ({ children }) => <p className="mt-6 font-serif text-[46px] font-medium leading-none tracking-tight tabular-nums">{children}</p>;

function Plan({ plan: p, usage, className }) {
  const yearly = p.cycle === "annual";
  return (
    <section className={`sheet p-7 ${className}`}>
      <div className="flex items-center justify-between gap-3"><h2 className="text-2xl">{p.name}</h2><Pill tone={SUB_STATE[p.state].tone}>{SUB_STATE[p.state].label}</Pill></div>
      <Amount>{formatINR(yearly ? p.bill : p.monthly)}</Amount>
      <p className="mt-2.5 text-sm text-muted">{yearly ? "a year" : "a month"}, before GST{p.addOns.length > 0 && `. With ${p.addOns.map((a) => a.name).join(", ")}`}</p>
      <p className="mt-4 text-[15px] font-semibold">{nextStep(p)}{WRITE[p.state]}</p>
      <div className="mt-7 border-t border-line/60 pt-6"><Usage usage={usage} /></div>
    </section>
  );
}

// What has to be paid now, or else the bill that comes next.
function NextInvoice({ due, next, howToPay, className }) {
  if (!due) {
    return (
      <section className={`sheet p-7 ${className}`}>
        <h2 className="text-2xl">Next invoice</h2>
        <Amount>{formatINR(next.total)}</Amount>
        <p className="mt-2.5 text-sm text-muted">with GST, {next.begun ? "on its way to you" : `on ${fullDay(next.on)}`}</p>
        <p className="mt-4 text-[15px] font-semibold">Nothing to pay right now</p>
      </section>
    );
  }
  const { first, count, open } = due, late = first.state === "overdue";
  return (
    <section className={`sheet !bg-accent-tint p-7 ${className}`}>
      <h2 className="text-2xl">To pay</h2>
      <Amount>{formatINR(open)}</Amount>
      <p className={`mt-2.5 text-[15px] font-semibold ${late ? "text-error" : ""}`}>{late ? "Was due on" : "Pay by"} {fullDay(first.dueAt)}</p>
      <div className="mt-6 space-y-3 border-t border-ink/10 pt-5 text-sm leading-relaxed">
        <p className="whitespace-pre-line">{howToPay || "Write to us and we'll tell you how to pay."}</p>
        <p className="text-muted">{count > 1 ? `This is for ${count} invoices. Pay ${first.no} first and write its number on the payment.` : `Write ${first.no} on the payment, so we can find it.`}</p>
      </div>
    </section>
  );
}

const suspendedLine = (due) => (due?.first.state === "overdue"
  ? "Guests can't order right now, and an invoice is overdue. Pay it, then write to us so we can switch ordering on again."
  : "Guests can't order right now. Write to us and we'll tell you why and what to do.");

export default function YourPlanPage() {
  const mine = useApi("/api/admin/subscription");
  return (
    <>
      <PageHead title="Your plan"><LinkButton href="/admin/support?about=plan">Ask for a change</LinkButton></PageHead>
      <Loaded of={mine}>{({ suspended, plan, usage, due, next, howToPay, plans, invoices }) => {
        const left = due || next ? "lg:col-span-3" : "lg:col-span-5";
        return <div className="space-y-6">
          {suspended && <p role="status" className="rounded-2xl bg-error-tint px-5 py-4 text-[15px] font-medium text-error">{suspendedLine(due)}</p>}
          <div className="grid items-start gap-6 lg:grid-cols-5">
            {plan ? <Plan plan={plan} usage={usage} className={left} /> : <Card className={left}><Empty title="No plan yet">Write to us and we&apos;ll set one up with you.</Empty></Card>}
            {(due || next) && <NextInvoice due={due} next={next} howToPay={howToPay} className="lg:col-span-2" />}
          </div>
          {invoices.length > 0 && (
            <Card title="Invoices" note="Press a number to get its PDF." flush>
              <Table label="Invoices" rows={invoices}
                columns={[
                  { key: "no", label: "Invoice", cell: (r) => <a href={`/api/admin/subscription/invoices/${r.id}/pdf`} className="font-bold text-ink underline decoration-ink/25 underline-offset-4 hover:decoration-ink">{r.no}<span className="sr-only"> as PDF</span></a> },
                  { key: "for", label: "For", cell: (r) => <span className="text-muted">{fullDay(r.from)} to {fullDay(r.to)}</span> },
                  { key: "state", label: "Status", cell: (r) => <Pill tone={INVOICE_STATE[r.state].tone}>{INVOICE_STATE[r.state].label}</Pill> },
                  { key: "total", label: "Amount", end: true, cell: (r) => <><strong>{formatINR(r.total)}</strong>{r.open > 0 && r.open < r.total && <span className="block text-[13px] text-muted">{formatINR(r.open)} open</span>}</> },
                ]} />
            </Card>
          )}
          {plans.length > 1 && (
            <More label="Compare the plans">
              <Card flush>
                <Table label="Plans" rows={plans} rowKey={(p) => p.code}
                  columns={[
                    { key: "name", label: "Plan", cell: (p) => <span className="font-bold">{p.name}{p.mine && <span className="font-normal text-muted"> (yours)</span>}</span> },
                    { key: "outlets", label: "Outlets", cell: (p) => outletsText(p.maxBranches) },
                    { key: "people", label: "People", cell: (p) => peopleText(p.maxStaff) },
                    { key: "price", label: "A month", end: true, cell: (p) => <><strong>{formatINR(p.price)}</strong>{p.yearly !== p.price && <span className="block text-[13px] text-muted">{formatINR(p.yearly)} if paid yearly</span>}</> },
                  ]} />
              </Card>
            </More>
          )}
        </div>;
      }}</Loaded>
    </>
  );
}
