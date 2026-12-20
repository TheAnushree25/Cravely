"use client";

import { useState } from "react";
import { Problem } from "@/components/console/kit";
import { leaveAccount } from "@/components/Providers";

export default function SignOut() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function leave() {
    setBusy(true); setError("");
    try { await leaveAccount(); }
    catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <div>
      <Problem error={error} />
      <button type="button" disabled={busy} onClick={leave} className="min-h-12 text-[15px] font-semibold text-muted underline underline-offset-4">{busy ? "Signing out…" : "Sign out"}</button>
    </div>
  );
}
