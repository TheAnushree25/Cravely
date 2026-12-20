import { formatINR } from "@/lib/menu";
import { makePdf, pdfResponse } from "@/modules/shared/pdf";
import { fullDay, methodLabel } from "./billingRules";

const party = (page, title, who) => {
  page.sub(title);
  page.text(who.name, { bold: true, gap: 0 });
  if (who.address) page.text(who.address, { gap: 0 });
  if (who.gstin) page.text(`GSTIN ${who.gstin}`, { gap: 0 });
};

// The paper for one invoice (see invoiceOf). The platform team and the café get the same one.
export async function invoicePdf(invoice) {
  const void_ = invoice.state === "void";
  const file = await makePdf({ title: `Invoice ${invoice.no}`, author: invoice.issuer.name }, (page) => {
    page.heading(`${invoice.issuer.gstin && invoice.tax ? "Tax invoice" : "Invoice"} ${invoice.no}`);
    if (void_) page.text(`Void since ${fullDay(invoice.voidedAt)}. Nothing has to be paid.`, { bold: true });
    page.text(`Issued ${fullDay(invoice.issuedAt)}${void_ ? "" : `, to be paid by ${fullDay(invoice.dueAt)}`}`, { muted: true });
    party(page, "From", invoice.issuer);
    party(page, "Billed to", invoice.billTo);
    page.gap(14);
    page.table([{ label: `For ${fullDay(invoice.from)} to ${fullDay(invoice.to)}`, width: 4 }, { label: "Amount", end: true }], invoice.lines.map((l) => [l.label, formatINR(l.amount)]), { size: 10 });
    page.rule();
    if (invoice.tax) {
      page.pair("Before tax", formatINR(invoice.amount));
      page.pair(invoice.taxPct ? `GST ${invoice.taxPct}%` : "GST", formatINR(invoice.tax));
    }
    page.pair("Total", formatINR(invoice.total), { bold: true, size: 12 });
    for (const p of invoice.payments) page.pair(`Paid ${fullDay(p.paidAt)}, ${methodLabel(p.method)}${p.reference ? ` ${p.reference}` : ""}`, `-${formatINR(p.amount)}`, { muted: true });
    if (invoice.payments.length) page.pair(invoice.open ? "Still to pay" : "Paid in full", formatINR(invoice.open), { bold: true });
    if (invoice.open && invoice.instructions) {
      page.sub("How to pay");
      page.text(invoice.instructions);
    }
  });
  return pdfResponse(file, invoice.no);
}
