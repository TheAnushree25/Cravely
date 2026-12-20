import { requireStaff } from "@/modules/access/guard";
import { assertSameOrigin } from "@/modules/access/origin";
import { readFiscal, saveFiscal } from "@/modules/pos/fiscal";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// Managers may look, only the owner may change.
export const GET = api(async () => readFiscal(await requireStaff("till.dayend")));

export const PUT = api(async (req) => {
  assertSameOrigin(req);
  const gate = await requireStaff("till.settings");
  return saveFiscal(gate, await readJson(req));
});
