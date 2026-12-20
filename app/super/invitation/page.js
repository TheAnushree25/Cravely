import InvitationForm from "@/components/console/InvitationForm";
import { invitedPerson } from "@/modules/staff/invitationPage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join the platform team", robots: { index: false }, referrer: "same-origin" };

export default async function PlatformInvitationPage({ searchParams }) {
  const { problem } = await searchParams;
  return <InvitationForm person={await invitedPerson(null)} place="Cravely platform" action="/api/super/invitation/accept" signIn="/super/login" problem={problem} />;
}
