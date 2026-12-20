"use client";

import SignIn from "@/components/console/SignIn";

export default function SuperLoginPage() {
  return (
    <SignIn title="Platform sign in" note="For the Cravely team." home="/super" wrong="Those details don't match a platform account.">
      <img src="/brand/cravely-lockup.svg" alt="Cravely" className="mb-5 h-8 w-auto" />
    </SignIn>
  );
}
