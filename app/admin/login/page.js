"use client";

import Link from "next/link";
import SignIn from "@/components/console/SignIn";
import { useBrand } from "@/components/Providers";

export default function AdminLoginPage() {
  const { brand } = useBrand();
  return (
    <SignIn title="Staff sign in" note="Forgotten your password? Ask the owner or your manager for a new sign-in link." home="/admin" wrong="Those details don't match a staff account at this café.">
      <div className="mb-5 flex items-center justify-between">
        <span className="font-serif text-lg font-bold">{brand.name}</span>
        <Link href="/menu" className="text-sm font-semibold text-brand-dark hover:underline">Guest menu</Link>
      </div>
    </SignIn>
  );
}
