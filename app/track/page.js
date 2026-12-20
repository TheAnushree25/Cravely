"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TableFrame, primary, secondary } from "@/components/diner/table/TableFrame";

export default function TrackPage() {
  const router = useRouter();
  const [challenge, setChallenge] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState("");
  const [orderNo, setOrderNo] = useState("");
  async function submit(e) {
    e.preventDefault();
    const code = new FormData(e.currentTarget).get("code");
    setBusy(true);
    setError("");
    try {
      const res = await fetch(challenge ? "/api/track/verify" : "/api/track/request", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(challenge ? { challengeId: challenge.challengeId, code } : { phone, orderNo }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Please try again.");
      else if (challenge) router.replace("/order/" + data.orderId);
      else setChallenge(data);
    } catch { setError("Check your connection and try again."); }
    finally { setBusy(false); }
  }
  const field = "mt-2 w-full rounded-xl border border-line bg-white p-3";
  return <TableFrame title={challenge ? "Check your messages" : "Find your order"}>
    <p className="my-5 text-sm leading-relaxed text-muted">{challenge ? "If " + phone + " has an order here from the past week, a six-digit code is on its way. It works for 10 minutes." : "Use the mobile number you ordered with. Leave the order number blank to see your latest order from the past week."}</p>
    <form onSubmit={submit} className="space-y-4 text-sm font-medium">
      {challenge ? <label className="block">Verification code
        <input key="code" name="code" required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} className={field} />
        {challenge.demoCode && <span>Demo code {challenge.demoCode}</span>}
      </label> : <>
        <label className="block">Mobile number<input type="tel" autoComplete="tel" required value={phone} onChange={e => setPhone(e.target.value)} className={field} /></label>
        <label className="block">Order number (optional)<input value={orderNo} onChange={e => setOrderNo(e.target.value)} className={field} /></label>
      </>}
      {error && <p role="alert" className="text-error">{error}</p>}
      <button className={primary} disabled={busy}>{busy ? "Checking…" : challenge ? "View my order" : "Text me a code"}</button>
    </form>
    {challenge && <button className={secondary + " mx-auto"} onClick={() => { setChallenge(null); setError(""); }}>Change number or resend</button>}
    <Link className={secondary} href="/menu">Back to menu</Link>
  </TableFrame>;
}
