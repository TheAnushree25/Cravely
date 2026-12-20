"use client";

import Link from "next/link";
import { useState } from "react";
import { send } from "@/components/console/api";
import { Field, Problem, Textarea } from "@/components/console/kit";
import { primary, secondary } from "@/components/diner/table/TableFrame";
import { PageTop } from "@/components/Header";

// What was said about an order, and the café's reply when there is one.
const Said = ({ feedback: f }) => (
  <div className="mt-6 space-y-3 text-[15px] leading-relaxed">
    <p className="font-semibold">You gave {f.rating} of 5.</p>
    {f.comment && <p className="text-muted [overflow-wrap:anywhere]">{f.comment}</p>}
    {f.reply && <div className="rounded-3xl bg-accent-tint px-5 py-4"><p className="text-[13px] text-muted">The café answered</p><p className="mt-1 [overflow-wrap:anywhere]">{f.reply}</p></div>}
  </div>
);

export default function FeedbackForm({ orderId, orderNo, before, share }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [given, setGiven] = useState(before);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try { setGiven((await send("/api/feedback", { body: { rating, comment, orderId } })).feedback); }
    catch (problem) { setError(problem.message); setBusy(false); }
  }
  if (given) {
    return (
      <main className="px-5 pb-12">
        <PageTop title="Thanks for sharing!" note={orderNo && `About order ${orderNo}.`} home="/menu" />
        <Said feedback={given} />
        <div className="mt-8">
          <Link href="/menu" className={primary}>Back to the menu</Link>
          {share > 0 && <Link href={`/account/shares${orderId ? `?orderId=${orderId}` : ""}`} className={secondary}>Posted about it? Get {share} points</Link>}
        </div>
      </main>
    );
  }
  return (
    <main className="px-5 pb-12">
      <PageTop title={orderNo ? "How was your order?" : "How was your visit?"} note={orderNo && `Order ${orderNo}.`} home="/menu" />
      <form onSubmit={submit} className="table-flow mt-8 space-y-7">
        <fieldset>
          <legend className="sr-only">Rate it from 1, poor, to 5, excellent</legend>
          <div className="flex justify-between">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" aria-pressed={rating === n} onClick={() => setRating(n)}
                className={`h-14 w-14 rounded-full font-serif text-xl transition-colors duration-150 ${rating === n ? "bg-ink text-white" : "bg-ink/[.05] hover:bg-ink/10"}`}>{n}</button>
            ))}
          </div>
          <p aria-hidden className="mt-2 flex justify-between text-[13px] text-muted"><span>Poor</span><span>Excellent</span></p>
        </fieldset>
        <Field label="Anything to add?" hint={`Optional, up to 250 characters.`}><Textarea rows={3} maxLength={250} value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
        <Problem error={error} />
        <button className={primary} disabled={!rating || busy}>{busy ? "Sending…" : "Send feedback"}</button>
      </form>
    </main>
  );
}
