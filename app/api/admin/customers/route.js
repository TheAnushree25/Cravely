import { requireStaff } from "@/modules/access/guard";
import { listCustomers } from "@/modules/customers/directory";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => listCustomers(await requireStaff("customers.view"), Object.fromEntries(query(req))));
