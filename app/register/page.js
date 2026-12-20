"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { safeLocalPath } from "@/modules/access/hosts";
import { PASSWORD_MIN, PASSWORD_PROBLEMS, passwordProblem } from "@/modules/access/password";

function RegisterInner() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeLocalPath(params.get("next"), "/menu");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const problem = passwordProblem(password, { email });
    setError(problem ? PASSWORD_PROBLEMS[problem] : "");
    if (problem) return;
    setLoading(true);
    try {
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || "Something went wrong. Please try again."); return; }
      const signed = await signIn("credentials", { redirect: false, email, password });
      router.push(signed?.ok ? next : `/login?next=${encodeURIComponent(next)}`);
    } catch {
      setError("Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <Link href="/" className="mb-8 block w-fit">
        <img src="/brand/cravely-logo.svg" alt="Cravely" className="h-24 w-auto" />
      </Link>
      <h1 className="text-2xl font-bold tracking-tight">Create your account</h1>
      <p className="mt-1 text-sm text-muted">Join to order, earn points and unlock rewards.</p>

      <form onSubmit={submit} className="mt-7 flex flex-col gap-3.5">
        <label className="text-sm font-semibold">
          Name
          <input type="text" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name"
            className="mt-1.5 w-full rounded-xl border border-line px-3.5 py-3 text-[15px] font-normal outline-none focus:border-brand" />
        </label>
        <label className="text-sm font-semibold">
          Email
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required
            className="mt-1.5 w-full rounded-xl border border-line px-3.5 py-3 text-[15px] font-normal outline-none focus:border-brand" />
        </label>
        <label className="text-sm font-semibold">
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={PASSWORD_MIN} maxLength={72} autoComplete="new-password" placeholder={`At least ${PASSWORD_MIN} characters`}
            className="mt-1.5 w-full rounded-xl border border-line px-3.5 py-3 text-[15px] font-normal outline-none focus:border-brand" />
        </label>
        {error && <div role="alert" className="rounded-lg bg-error-tint px-3 py-2 text-sm font-medium text-error">{error}</div>}
        <button disabled={loading}
          className="mt-1 rounded-xl bg-brand py-3.5 text-[15px] font-bold text-white active:scale-[.98] disabled:opacity-50">
          {loading ? "Creating…" : "Create account"}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-muted">
        Already have an account? <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-bold text-brand-dark">Sign in</Link>
      </p>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <RegisterInner />
    </Suspense>
  );
}
