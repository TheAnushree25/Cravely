"use client";

import "../workspaces.css";

import Link from "next/link";
import { usePathname } from "next/navigation";
import AnnouncementBanner from "@/components/admin/AnnouncementBanner";
import Icon from "@/components/console/Icon";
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
      head={
        <div className="flex items-center gap-2.5">
          <span aria-hidden="true" className="table-primary grid h-9 w-9 shrink-0 place-items-center rounded-lg text-sm font-extrabold">{brand.name?.[0] || "C"}</span>
          <span className="min-w-0"><span className="block truncate text-sm font-bold leading-tight">{brand.name}</span><span className="block text-[12px] text-muted">Café console</span></span>
        </div>
      }
      foot={<Link href="/menu" className="flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted hover:bg-canvas"><Icon name="shop" size={19} />View store</Link>}
      banner={(me) => me.cafe.suspended
        ? <p role="alert" className="border-b border-line bg-error-tint px-5 py-3 text-sm font-semibold text-error">Ordering is switched off because this café is suspended. Your plan shows why.</p>
        : <AnnouncementBanner />}>
      {children}
    </Shell>
  );
}
