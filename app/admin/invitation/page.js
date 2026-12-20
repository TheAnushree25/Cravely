import { redirect } from "next/navigation";
import InvitationForm from "@/components/console/InvitationForm";
import { getHostTenant } from "@/lib/tenant";
import { invitedPerson } from "@/modules/staff/invitationPage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join the team", robots: { index: false }, referrer: "same-origin" };

export default async function InvitationPage({ searchParams }) {
  const { token, problem } = await searchParams;
  if (token) redirect(`/api/admin/invitation/open?token=${encodeURIComponent(token)}`); // links sent before the clean page existed
  const cafe = await getHostTenant();
  const person = cafe && (await invitedPerson(cafe.id));
  return <InvitationForm person={person} place={cafe?.name} action="/api/admin/invitation/accept" signIn="/admin/login" problem={problem} />;
}
