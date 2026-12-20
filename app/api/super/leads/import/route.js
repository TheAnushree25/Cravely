import { requirePlatform } from "@/modules/access/guard";
import { importOld, previewOld } from "@/modules/platform/leads";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// Enquiries from before there was a list of leads: look first, then bring them in.
export const GET = api(async () => {
  await requirePlatform("leads", true);
  return previewOld();
});

export const POST = api(async () => {
  const { person } = await requirePlatform("leads", true);
  return importOld(person);
});
