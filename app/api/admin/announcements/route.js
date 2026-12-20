import { requireStaff } from "@/modules/access/guard";
import { mark, newsFor } from "@/modules/platform/announcements";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async () => ({ rows: await newsFor(await requireStaff()) }));

// { id, action: "seen" | "ack" | "dismiss" }
export const POST = api(async (req) => {
  const gate = await requireStaff();
  return mark(gate, await readJson(req));
});
