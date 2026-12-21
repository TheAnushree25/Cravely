import { headers } from "next/headers";
import Link from "next/link";
import { parseHost } from "@/modules/access/hosts";

import SignIn from "@/components/console/SignIn";

export default async function SuperLoginPage() {
  const site = parseHost((await headers()).get("host"));
  return (
    <SignIn title="Platform sign in" note="For the Cravely team." home="/super" wrong="Those details don't match a platform account.">
      <div className="mb-8 flex items-center justify-between gap-3">
        <img src="/brand/cravely-lockup.svg" alt="Cravely" className="h-8 w-auto" />
        {site.kind !== "platform" && <Link href="/" className="text-sm font-semibold">Back home</Link>}
      </div>
    </SignIn>
  );
}
