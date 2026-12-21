"use client";

import "../workspaces.css";

import { usePathname } from "next/navigation";
import Shell from "@/components/console/Shell";
import { platformNav } from "@/modules/access/nav";

export default function SuperLayout({ children }) {
  const path = usePathname();
  if (path === "/super/login" || path === "/super/invitation") return children;
  return (
    <Shell dark meUrl="/api/super/me" login="/super/login" search={() => ({ url: "/api/super/search", page: "/super/search", hint: "Search the platform" })} navFor={(me) => platformNav(me.role)}
      head={<div className="flex items-center gap-2.5"><img src="/brand/cravely-lockup-cream.svg" alt="Cravely" className="h-7 w-auto" /><span className="border-l border-white/20 pl-2.5 text-sm font-bold">Platform</span></div>}>
      {children}
    </Shell>
  );
}
