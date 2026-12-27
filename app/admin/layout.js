"use client";

import "../workspaces.css";

import { usePathname } from "next/navigation";
import NewsBell from "@/components/admin/AnnouncementBanner";
import Shell from "@/components/console/Shell";
import { useBrand } from "@/components/Providers";
import { cafeHome, cafeNav } from "@/modules/access/nav";

const view = (me) => ({ role: me.role, pos: me.cafe.pos, suspended: me.cafe.suspended });

export default function AdminLayout({ children }) {
  const path = usePathname();
  const { brand } = useBrand();
  if (path === "/admin/login" || path === "/admin/invitation") return children;

  return (
    <Shell meUrl="/api/admin/me" login="/admin/login" search={(me) => !me.cafe.suspended && { url: "/api/admin/search", page: "/admin/search", hint: "Search orders, items, guests" }} navFor={(me) => cafeNav(view(me))} homeFor={(me) => cafeHome(view(me))}
      brand={{ name: brand.name, note: "Café console", letter: [...(brand.name || "Café").replace(/^the\s+/i, "")][0].toUpperCase() }}
      links={() => [{ href: "/menu", label: "Store", icon: "shop", newTab: true }]}
      bell={() => <NewsBell />}
      banner={(me) => me.cafe.suspended && (
        <div className="mx-auto w-full max-w-[1240px] px-4 sm:px-6 lg:px-8">
          <p role="alert" className="rounded-2xl bg-error-tint px-5 py-3 text-sm font-medium text-error">Ordering is switched off because this café is suspended. Your plan shows why.</p>
        </div>
      )}>
      {children}
    </Shell>
  );
}
