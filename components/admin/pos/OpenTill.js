"use client";

import { useState } from "react";
import { send, useAction } from "@/components/console/api";
import { Button, Field, Input, Problem } from "@/components/console/kit";
import Icon from "@/components/console/Icon";

// The one question before the first bill of a shift.
export default function OpenTill({ branchId, onDone }) {
  const [cash, setCash] = useState("");
  const { busy, error, run } = useAction();
  return (
    <form className="sheet mx-auto max-w-md p-8 text-center" onSubmit={(e) => { e.preventDefault(); run(async () => { await send("/api/pos/shift/open", { body: { branchId, openingFloat: Number(cash || 0) } }); onDone(); }); }}>
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-brand-tint text-brand"><Icon name="till" size={30} /></span>
      <h2 className="mt-5 text-2xl font-medium">Open the till</h2>
      <p className="mt-1 text-sm text-muted">Count the cash in the drawer before the first guest.</p>
      <Field label="Cash in the drawer (₹)" className="mt-6 text-left"><Input autoFocus inputMode="numeric" placeholder="0" value={cash} onChange={(e) => setCash(e.target.value.replace(/\D/g, "").slice(0, 7))} className="!min-h-14 text-center font-serif !text-2xl" /></Field>
      {error && <Problem error={error} className="mt-4" />}
      <Button type="submit" busy={busy} className="mt-5 w-full !min-h-12">Open till</Button>
    </form>
  );
}
