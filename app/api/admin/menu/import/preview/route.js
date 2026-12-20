import { requireStaff } from "@/modules/access/guard";
import { createPreview } from "@/modules/menu/import";
import { AppError } from "@/modules/shared/errors";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => {
  const gate = await requireStaff("menu.write");
  if (Number(req.headers.get("content-length")) > 2_000_000) throw new AppError("This file is too big. Split it and import one part at a time.", 413);
  return createPreview(gate, await readJson(req));
});
