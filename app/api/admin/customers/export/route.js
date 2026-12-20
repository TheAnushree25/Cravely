import { requireStaff } from "@/modules/access/guard";
import { exportCustomers } from "@/modules/customers/directory";
import { csvResponse } from "@/modules/reporting/download";
import { api, query } from "@/modules/shared/http";
import { istParts, todayIst } from "@/modules/shared/time";

export const dynamic = "force-dynamic";

const day = (at) => (at ? istParts(at).dateStr : "");

export const GET = api(async (req) => csvResponse({
  name: `customers-${todayIst()}.csv`,
  rows: await exportCustomers(await requireStaff("customers.export"), Object.fromEntries(query(req))),
  columns: [
    { key: "name", label: "Name" }, { key: "phone", label: "Phone" }, { key: "email", label: "Email" }, { key: "points", label: "Points" }, { key: "tier", label: "Tier" },
    { key: "orders", label: "Orders" }, { key: "spent", label: "Spent (₹)", value: (r) => (r.spentPaise / 100).toFixed(2) }, { key: "last", label: "Last visit", value: (r) => day(r.lastAt) },
    { key: "joined", label: "Joined", value: (r) => day(r.joinedAt) }, { key: "messages", label: "Allows messages", value: (r) => (r.messages ? "Yes" : "No") },
  ],
}));
