import { redirect } from "next/navigation";

// An address from before. The order's own page says what is paid and what happens next.
export default async function SuccessPage({ searchParams }) {
  const { id } = await searchParams;
  redirect(typeof id === "string" && id ? `/order/${encodeURIComponent(id)}` : "/track");
}
