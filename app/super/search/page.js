"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Card, PageHead } from "@/components/console/kit";
import { SearchBox } from "@/components/console/Search";

function Find() {
  return <SearchBox url="/api/super/search" hint="Café, person, invoice or ticket" start={useSearchParams().get("q") || ""} autoFocus />;
}

export default function SearchPage() {
  return <div className="max-w-2xl"><PageHead title="Search" /><Card><Suspense><Find /></Suspense></Card></div>;
}
