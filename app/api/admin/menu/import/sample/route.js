import { requireStaff } from "@/modules/access/guard";
import { SAMPLE } from "@/modules/menu/rows";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The mark in front tells Excel that the file is UTF-8, so "Café" stays "Café".
export const GET = api(async () => {
  await requireStaff("menu.write");
  return new Response(`\uFEFF${SAMPLE}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="menu-example.csv"' } });
});
