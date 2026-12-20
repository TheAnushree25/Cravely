import AppShell from "@/components/AppShell";
import Guide, { GuideOff } from "@/components/diner/menu/Guide";
import { QUESTION_MAX } from "@/lib/ai";
import { getCurrentTenant } from "@/lib/tenant";
import { readBinding, servingBranch } from "@/modules/branches/context";
import { askGuide } from "@/modules/menu/recommendations";
import { text } from "@/modules/shared/errors";

export const dynamic = "force-dynamic";

// /ai?q=… is answered right here by the café's own rules, so a link or a plain form is
// enough. The outlet comes from the phone's table, never from the address.
export default async function GuidePage({ searchParams }) {
  const cafe = await getCurrentTenant();
  if (!cafe?.aiAssistant) return <AppShell><GuideOff /></AppShell>;
  const asked = text((await searchParams).q, QUESTION_MAX);
  if (!asked) return <Guide asked="" talk={[]} />;
  const branch = await servingBranch(cafe.id, await readBinding(cafe.id));
  const { intro, picks } = await askGuide({ tenant: cafe, branch, query: asked });
  return <Guide key={asked} asked={asked} talk={[{ from: "me", text: asked }, { from: "guide", text: intro, picks }]} />;
}
