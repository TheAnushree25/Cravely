import { makePdf } from "@/modules/shared/pdf";
import { formatPaise } from "@/modules/shared/money";

export function receiptPdf(r) {
  return makePdf({ title: `${r.title} ${r.orderNo}`, author: r.cafe }, (page) => {
    page.heading(r.cafe);
    for (const line of [r.outlet.name, r.outlet.address, r.outlet.gstin && `GSTIN ${r.outlet.gstin}`, r.outlet.fssai && `FSSAI ${r.outlet.fssai}`]) if (line) page.text(line, { muted: true, gap: 0 });
    page.gap(14);
    page.text(`${r.title} ${r.orderNo}`, { size: 14, bold: true });
    if (r.notice) page.text(r.notice, { bold: true, gap: 6 });
    if (r.invoiceNo) page.pair("Bill number", r.invoiceNo);
    page.pair("Ordered", r.placedAt);
    if (r.paidAt) page.pair("Paid", r.paidAt);
    page.pair("Service", r.service);
    page.rule();
    for (const l of r.lines) page.pair(`${l.qty} × ${l.name}${l.detail ? ` (${l.detail})` : ""}`, formatPaise(l.paise));
    page.rule();
    for (const row of r.rows) page.pair(row.label, formatPaise(row.paise), { muted: true });
    page.gap(4);
    page.pair("Total", formatPaise(r.totalPaise), { size: 13, bold: true });
    page.pair("Payment", r.payment);
    page.gap(16);
    for (const line of r.footer) page.text(line, { muted: true });
  });
}
