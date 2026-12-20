"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { formatINR } from "@/lib/menu";
import { useCart } from "./Providers";

// The way to the bag, on the pages where things are added to one.
export default function CartBar() {
  const path = usePathname();
  const shop = path.startsWith("/shop");
  const { count, subtotal } = useCart(shop ? "shop" : "food");
  if (!count || !(shop || path === "/" || path.startsWith("/menu") || path.startsWith("/ai"))) return null;
  return (
    <Link href={shop ? "/cart?bag=shop" : "/cart"} className="table-primary fade-up mx-4 mb-3 flex min-h-14 items-center justify-between rounded-2xl px-5 text-base font-semibold shadow-pop">
      <span>{shop ? "View shop bag" : "View bag"}</span>
      <span className="font-normal tabular-nums">{count} {count === 1 ? "item" : "items"} · {formatINR(subtotal)}</span>
    </Link>
  );
}
