"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "./console/Icon";
import { useCart } from "./Providers";

const under = (path, bases) => bases.some((b) => path === b || path.startsWith(`${b}/`));

export default function BottomNav() {
  const path = usePathname();
  const food = useCart().count;
  const shop = useCart("shop").count;
  const tabs = [
    { label: "Menu", icon: "cup", href: "/menu", on: path === "/" || under(path, ["/menu", "/item", "/ai"]) },
    { label: "Shop", icon: "store", href: "/shop", on: under(path, ["/shop"]) },
    { label: "Bag", icon: "shop", href: !food && shop ? "/cart?bag=shop" : "/cart", on: under(path, ["/cart"]), count: food + shop },
    { label: "Account", icon: "team", href: "/account", on: under(path, ["/account", "/rewards"]) },
  ];
  return (
    <nav aria-label="Main" className="grid grid-cols-4 border-t border-line/60 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
      {tabs.map((t) => (
        <Link key={t.label} href={t.href} aria-current={t.on ? "page" : undefined}
          className={`flex min-h-[62px] flex-col items-center justify-center gap-1 text-[13px] font-semibold transition-colors duration-150 ${t.on ? "text-brand" : "text-muted hover:text-ink"}`}>
          <span className="relative">
            <Icon name={t.icon} size={24} />
            {t.count > 0 && <span className="absolute -right-3 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-xs font-bold tabular-nums text-white">{t.count}</span>}
          </span>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
