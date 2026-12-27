"use client";

import "../workspaces.css";

import { usePathname } from "next/navigation";
import Shell from "@/components/console/Shell";
import { platformNav } from "@/modules/access/nav";
import AttentionBell from "./AttentionBell";

export default function SuperLayout({ children }) {
  const path = usePathname();
  if (path === "/super/login" || path === "/super/invitation") return children;
  return (
    <Shell meUrl="/api/super/me" login="/super/login" search={() => ({ url: "/api/super/search", page: "/super/search", hint: "Search the platform" })} navFor={(me) => platformNav(me.role)}
      brand={{ name: "Cravely", note: "Platform", logo: "/brand/cravely-mark.svg" }}
      bell={() => <AttentionBell />}>
      {children}
    </Shell>
  );
}
