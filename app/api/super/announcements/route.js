import { requirePlatform } from "@/modules/access/guard";
import { history, publish } from "@/modules/platform/announcements";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await requirePlatform("announcements");
  return history({ page: query(req).get("page") });
});

export const POST = api(async (req) => {
  const { person } = await requirePlatform("announcements", true);
  return publish(person, await readJson(req));
});
