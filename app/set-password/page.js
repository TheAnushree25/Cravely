import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// Owners were sent links to this address before invitations had their own page.
export default async function SetPasswordPage({ searchParams }) {
  const { token = "" } = await searchParams;
  redirect(`/api/admin/invitation/open?token=${encodeURIComponent(String(token))}`);
}
