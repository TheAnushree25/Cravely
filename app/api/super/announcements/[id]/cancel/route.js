import { requirePlatform } from "@/modules/access/guard";
import { cancel } from "@/modules/platform/announcements";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const POST = api(async (_req, { id }) => {
  const { person } = await requirePlatform("announcements", true);
  return cancel(person, id);
});
