import Link from "next/link";
import { PASSWORD_MIN, PASSWORD_PROBLEMS } from "@/modules/access/password";
import { consoleFont } from "./font";
import { buttonClass, inputClass } from "./plain";

const PROBLEMS = { ...PASSWORD_PROBLEMS, match: "The two passwords aren't the same.", busy: "Too many tries. Please wait a few minutes.", failed: "Something went wrong on our side. Please try again." };

// Choosing a password from an invitation link. An ordinary form, so it also works before
// (or without) the page's scripts.
export default function InvitationForm({ place, person, action, signIn, problem }) {
  return (
    <main className={`console ${consoleFont.variable} grid min-h-dvh place-items-center px-5 py-10`}>
      <div className="sheet w-full max-w-sm p-7">
        {person ? <>
          <p className="text-sm font-semibold text-muted">{place}</p>
          <h1 className="mt-1 text-xl font-bold">{person.joining ? `Welcome, ${person.name || "there"}` : "Choose a new password"}</h1>
          <p className="mt-1 text-sm text-muted">{person.joining ? "Choose a password to finish joining the team." : "Your old password stops working."} You sign in with <strong className="text-ink [overflow-wrap:anywhere]">{person.email}</strong>.</p>
          <form method="post" action={action} className="mt-5 space-y-4">
            <input type="hidden" name="username" autoComplete="username" value={person.email} readOnly />
            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-semibold">Password</label>
              <input id="password" name="password" type="password" autoComplete="new-password" required minLength={PASSWORD_MIN} maxLength={72} aria-describedby="password-hint" className={inputClass} />
              <p id="password-hint" className="mt-1 text-[13px] text-muted">At least {PASSWORD_MIN} characters. A few words you&apos;ll remember work well.</p>
            </div>
            <div>
              <label htmlFor="again" className="mb-1.5 block text-sm font-semibold">Type it again</label>
              <input id="again" name="again" type="password" autoComplete="new-password" required minLength={PASSWORD_MIN} maxLength={72} className={inputClass} />
            </div>
            {PROBLEMS[problem] && <p role="alert" className="rounded-xl bg-error-tint px-4 py-3 text-sm font-medium text-error">{PROBLEMS[problem]}</p>}
            <button className={`${buttonClass()} w-full`}>Save password</button>
          </form>
        </> : <>
          <h1 className="text-xl font-bold">This link doesn&apos;t work any more</h1>
          <p className="mt-2 text-sm text-muted">It has expired, was already used, or a newer one was sent. Ask whoever sent it for a new link.</p>
          <Link href={signIn} className={`${buttonClass("plain")} mt-5 w-full`}>Go to sign in</Link>
        </>}
      </div>
    </main>
  );
}
