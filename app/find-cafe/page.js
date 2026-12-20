import Link from "next/link";
import { buttonClass, inputClass } from "@/components/console/plain";

export const metadata = { title: "Find your café", robots: { index: false } };

const PROBLEMS = { none: "We couldn't find a café with that name. Check the spelling, or open the link your café gave you.", busy: "Too many tries. Please wait a few minutes." };

// Every café has its own web address, so signing in starts there.
export default async function FindCafePage({ searchParams }) {
  const { problem, as } = await searchParams;
  return (
    <main className="grid min-h-dvh place-items-center bg-canvas px-5 py-10">
      <div className="w-full max-w-sm">
        <Link href="/"><img src="/brand/cravely-lockup.svg" alt="Cravely" className="mb-5 h-8 w-auto" /></Link>
        <form action="/api/find-cafe" className="rounded-2xl border border-line bg-white p-6 shadow-card">
          <h1 className="text-xl font-bold">Which café is it?</h1>
          <p className="mt-1 text-sm text-muted">You sign in at your café&apos;s own address.</p>
          <label htmlFor="cafe" className="mb-1.5 mt-5 block text-sm font-semibold">Café name or web address</label>
          <input id="cafe" name="cafe" required maxLength={80} autoComplete="organization" className={inputClass} aria-describedby={PROBLEMS[problem] ? "cafe-problem" : undefined} />
          {PROBLEMS[problem] && <p id="cafe-problem" role="alert" className="mt-2 text-sm font-medium text-error">{PROBLEMS[problem]}</p>}
          <fieldset className="mt-4">
            <legend className="text-sm font-semibold">I am</legend>
            {[["guest", "a guest"], ["staff", "on the café's team"]].map(([id, label]) => (
              <label key={id} className="flex min-h-11 items-center gap-3 text-sm"><input type="radio" name="as" value={id} defaultChecked={(as === "staff") === (id === "staff")} className="h-5 w-5 accent-[rgb(var(--brand))]" />{label}</label>
            ))}
          </fieldset>
          <button className={`${buttonClass()} mt-3 w-full`}>Continue</button>
        </form>
      </div>
    </main>
  );
}
