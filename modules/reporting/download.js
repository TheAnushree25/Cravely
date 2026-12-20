import { toCsv } from "@/modules/shared/csv";

// A spreadsheet to save. The mark in front tells Excel that the text is UTF-8, so names in
// Indian scripts survive.
export const csvResponse = ({ name, rows, columns }) => new Response(`\uFEFF${toCsv(rows, columns)}`, {
  headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
});
