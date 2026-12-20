import Link from "next/link";
import AppShell from "@/components/AppShell";
import { primary } from "@/components/diner/table/TableFrame";
import { PageTop } from "@/components/Header";
import RowLink from "./RowLink";

// What a page of the account shows somebody who isn't signed in: why to, and what works without.
export default function SignInFirst({ title, note, next, home, children }) {
  return (
    <AppShell>
      <main className="px-5 pb-12">
        <PageTop title={title} note={note} home={home} />
        <Link href={`/login?next=${encodeURIComponent(next)}`} className={`${primary} mt-7`}>Sign in</Link>
        <nav aria-label="Without an account" className="mt-8 divide-y divide-line/60">
          <RowLink href="/track" note="With the mobile number you ordered with">Find an order</RowLink>
          {children}
        </nav>
      </main>
    </AppShell>
  );
}
