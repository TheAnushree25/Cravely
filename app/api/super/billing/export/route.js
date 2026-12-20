import { recordAudit } from "@/lib/audit";
import { requirePlatform } from "@/modules/access/guard";
import { allInvoices, allPayments } from "@/modules/platform/billing";
import { CYCLES, INVOICE_STATE, methodLabel, SUB_STATE } from "@/modules/platform/billingRules";
import { allSubscriptions } from "@/modules/platform/subscriptions";
import { csvResponse } from "@/modules/reporting/download";
import { AppError } from "@/modules/shared/errors";
import { api, query } from "@/modules/shared/http";
import { todayIst } from "@/modules/shared/time";

export const dynamic = "force-dynamic";

const day = (field) => (row) => (row[field] ? todayIst(row[field]) : "");

// The same rows as on the screen, all pages of them.
const LISTS = {
  invoices: [allInvoices, [
    { label: "Invoice", key: "no" }, { label: "Café", key: "cafe" }, { label: "Status", value: (r) => INVOICE_STATE[r.state].label },
    { label: "Issued", value: day("issuedAt") }, { label: "Pay by", value: day("dueAt") }, { label: "From", value: day("from") }, { label: "To", value: day("to") },
    { label: "Before tax", key: "amount" }, { label: "Tax", key: "tax" }, { label: "Total", key: "total" }, { label: "Paid", key: "paid" }, { label: "Open", key: "open" },
  ]],
  payments: [allPayments, [
    { label: "Date", value: day("paidAt") }, { label: "Café", key: "cafe" }, { label: "Invoice", key: "no" }, { label: "Paid by", value: (r) => methodLabel(r.method) },
    { label: "Reference", key: "reference" }, { label: "Amount", key: "amount" }, { label: "Entered by", key: "by" },
  ]],
  subscriptions: [allSubscriptions, [
    { label: "Café", key: "cafe" }, { label: "Plan", key: "plan" }, { label: "Paid", value: (r) => CYCLES[r.cycle].label }, { label: "Status", value: (r) => SUB_STATE[r.state].label },
    { label: "Price a month", key: "monthly" }, { label: "Add-ons", value: (r) => r.addOns.map((a) => a.name).join("; ") }, { label: "Trial ends", value: day("trialEndsAt") }, { label: "Renews", value: (r) => r.renews || "" },
  ]],
};

export const GET = api(async (req) => {
  const { person } = await requirePlatform("billing");
  const { list = "invoices", ...filter } = Object.fromEntries(query(req));
  if (!Object.hasOwn(LISTS, list)) throw new AppError("Choose which list to download.");
  const [load, columns] = LISTS[list];
  const rows = await load(filter);
  await recordAudit({ person, action: "billing.export", target: list, meta: { rows: rows.length, filter } });
  return csvResponse({ name: `cravely-${list}-${todayIst()}.csv`, rows, columns });
});
