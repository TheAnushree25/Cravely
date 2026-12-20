import { requirePlatform } from "@/modules/access/guard";
import { PLATFORM_ROLE_LABEL, platformAreas } from "@/modules/access/rules";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  const { person } = await requirePlatform(null);
  return { ...person, roleLabel: PLATFORM_ROLE_LABEL[person.role], areas: platformAreas(person.role) };
});
