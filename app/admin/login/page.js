import { headers } from "next/headers";
import Link from "next/link";
import SignIn from "@/components/console/SignIn";
import { getHostTenant } from "@/lib/tenant";
import { prisma } from "@/lib/db";
import { parseHost } from "@/modules/access/hosts";
import { demoSlugs } from "@/modules/access/demo";

export default async function AdminLoginPage() {
  const site = parseHost((await headers()).get("host"));
  const choices = demoSlugs(site);
  const cafe = await getHostTenant();
  const cafes = choices.length > 1 ? await prisma.tenant.findMany({
    where: { slug: { in: choices } }, select: { slug: true, name: true }, orderBy: { name: "asc" },
  }) : [];
  return (
    <SignIn title="Staff sign in" note="Use your café team email and password. Your manager can send a new sign-in link." home="/admin" wrong="Those details don't match a staff account at this café.">
      <div className="mb-6 flex items-center justify-between gap-5">
        <Link href="/"><img src="/brand/cravely-lockup.svg" alt="Cravely home" className="h-8" /></Link>
        <Link href="/menu" className="text-sm font-semibold hover:underline">Guest menu</Link>
      </div>
      {cafes.length > 1 ? <nav aria-label="Choose café" className="mb-5 grid gap-1 rounded-2xl bg-canvas p-1.5">
        {cafes.map(c => <a key={c.slug} href={`/c/${c.slug}/admin/login`} aria-current={cafe?.slug === c.slug ? "page" : undefined}
          className="flex min-h-11 items-center justify-between rounded-xl px-4 text-sm font-semibold hover:bg-white aria-[current=page]:bg-white aria-[current=page]:shadow-sm">
          {c.name}{cafe?.slug === c.slug && <span aria-hidden>✓</span>}
        </a>)}
      </nav> : <p className="mb-2 text-sm font-medium text-muted">{cafe?.name}</p>}
    </SignIn>
  );
}
