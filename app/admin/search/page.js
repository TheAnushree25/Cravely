"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { queryString } from "@/components/console/api";
import { Card, Loading, PageHead } from "@/components/console/kit";
import { SearchBox } from "@/components/console/Search";

function Search() {
  const start = useSearchParams().get("q") || "";
  // Keeps the words in the address, so coming back from a result finds the same list again.
  const keep = (e) => window.history.replaceState(null, "", `/admin/search${queryString({ q: e.target.value.trim() })}`);
  return <div onInput={keep}><SearchBox url="/api/admin/search" start={start} autoFocus hint="Search orders, items, guests" /></div>;
}

export default function SearchPage() {
  return (
    <div className="max-w-2xl">
      <PageHead title="Search" />
      <Card><Suspense fallback={<Loading />}><Search /></Suspense></Card>
    </div>
  );
}
