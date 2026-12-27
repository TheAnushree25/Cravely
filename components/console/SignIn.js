"use client";

import { signIn } from "next-auth/react";
import { useEffect, useState } from "react";
import { safeLocalPath } from "@/modules/access/hosts";
import { signInMessage } from "@/modules/access/messages";
import { consoleFont } from "./font";
import { Button, Field, Input } from "./kit";

// The password sign-in of both consoles.
export default function SignIn({ title, note, home, wrong, children }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setError(signInMessage(q.get("error"), wrong));
    setJoined(q.get("joined") === "1");
  }, [wrong]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    const res = await signIn("credentials", { email, password, audience: home === "/admin" ? "staff" : "platform", redirect: false }).catch(() => ({ error: "TRY_AGAIN" }));
    if (!res?.ok || res.error) { setBusy(false); setError(signInMessage(res?.error || "CredentialsSignin", wrong)); return; }
    const next = safeLocalPath(new URLSearchParams(window.location.search).get("next"), home);
    window.location.assign(next === home || next.startsWith(`${home}/`) ? next : home);
  }

  return (
    <main className={`entry ${consoleFont.variable}`}>
      <div className="entry-panel">
        {children}
        <form onSubmit={submit} method="post" className="space-y-2">
          <h1 className="text-[32px] leading-tight">{title}</h1>
          {note && <p className="mt-1 text-sm text-muted">{note}</p>}
          {joined && <p role="status" className="mt-4 rounded-xl bg-green-50 px-4 py-3 text-sm font-medium text-green-800">Your password is set. Sign in to start.</p>}
          <Field label="Email" className="mt-5"><Input type="email" name="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
          <Field label="Password" className="mt-4"><Input type="password" name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
          {error && <p role="alert" className="mt-4 rounded-xl bg-error-tint px-4 py-3 text-sm font-medium text-error">{error}</p>}
          <Button type="submit" busy={busy} busyText="Signing in…" className="mt-5 w-full">Sign in</Button>
        </form>
      </div>
    </main>
  );
}
