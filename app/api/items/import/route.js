import { requireStaff } from "@/modules/access/guard";
import { commitPreview, createPreview } from "@/modules/menu/import";
import { COLUMNS, FILE } from "@/modules/menu/rows";
import { toCsv } from "@/modules/shared/csv";
import { AppError } from "@/modules/shared/errors";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The older import takes { items: [{ name, price, category, … }] }. The items become a file and
// go the same way as one chosen on the import page.
export const POST = api(async (req) => {
  const gate = await requireStaff("menu.write");
  const { items } = await readJson(req);
  if (!Array.isArray(items) || !items.length || items.length > FILE.rows) throw new AppError(`Send a list of 1 to ${FILE.rows} items.`);
  const { id } = await createPreview(gate, { csv: toCsv(items.filter((i) => i && typeof i === "object"), COLUMNS) });
  return commitPreview(gate, { id });
});
