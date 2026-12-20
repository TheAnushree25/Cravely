"use client";

import Link from "next/link";
import { useCart } from "@/components/Providers";
import { Icon } from "./TableFrame";

export default function TableBanner() {
  const { table } = useCart();
  if (!table?.label) return null;
  return <Link href="/table" className="flex min-h-12 items-center gap-2 py-1 text-sm">
    <Icon name="pin" />
    <span className="min-w-0 flex-1">
      <strong className="block truncate text-base">Table {table.label}</strong>
      <span className="block truncate text-xs text-muted">{table.accepting === false ? "Browsing only" : table.branch}</span>
    </span>
    <Icon name="arrow" size={16} />
  </Link>;
}
