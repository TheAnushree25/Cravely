"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useBrand, useCart } from "@/components/Providers";
import { TableFrame, primary, secondary } from "@/components/diner/table/TableFrame";
import { payWithRazorpay } from "@/components/diner/table/payment";

export default function PayResumePage() {
  const { id } = useParams();
  const router = useRouter();
  const { brand } = useBrand();
  const { refreshCart } = useCart();
  const [busy, setPlacing] = useState(false);
  const [error, setError] = useState("");
  async function resume() {
    setPlacing(true);
    setError("");
    try {
      const res = await fetch("/api/payments/razorpay/order", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resumeId: id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      await payWithRazorpay(data, { brand, router, refreshCart, setError, setPlacing });
    } catch (e) { setError(e.message || "Check your connection and try again."); setPlacing(false); }
  }
  return <TableFrame title="Resume payment">
    <p className="my-5 text-muted">If your bank shows a charge, check your order status before trying again.</p>
    {error && <p className="mb-4 text-error" role="alert">{error}</p>}
    <button className={primary} disabled={busy} onClick={resume}>{busy ? "Checking payment…" : "Continue payment"}</button>
    <Link href={`/order/${id}`} className={secondary}>Check order status</Link>
  </TableFrame>;
}
