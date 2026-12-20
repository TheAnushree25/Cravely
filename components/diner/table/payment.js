function loadRazorpay() {
  return new Promise((resolve, reject) => {
    if (typeof window !== "undefined" && window.Razorpay) return resolve();
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Couldn't load the payment SDK."));
    document.body.appendChild(s);
  });
}

export async function payWithRazorpay(rd, { brand, router, refreshCart, setError, setPlacing }) {
  if (rd.paid) { // the money had already arrived
    await refreshCart?.();
    router.push(`/order/${encodeURIComponent(rd.orderId)}`);
    return;
  }
  await loadRazorpay();
  const rzp = new window.Razorpay({
    key: rd.keyId,
    order_id: rd.razorpayOrderId,
    amount: rd.amount,
    currency: rd.currency || "INR",
    name: brand.name || "Cafe",
    description: "Order payment",
    theme: { color: brand.brandHex },
    handler: async (resp) => {
      try {
        const v = await fetch("/api/payments/razorpay/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            razorpayOrderId: resp.razorpay_order_id,
            razorpayPaymentId: resp.razorpay_payment_id,
            signature: resp.razorpay_signature,
            orderId: rd.orderId,
          }),
        });
        const vd = await v.json();
        if (!v.ok) throw new Error(vd.error || "Payment verification failed");
        await refreshCart?.();
        router.push(`/order/${encodeURIComponent(rd.orderId)}`);
      } catch (e) {
        setError(e.message);
        router.replace(`/order/${rd.orderId}`);
        setPlacing(false);
      }
    },
    modal: { ondismiss: () => { setPlacing(false); router.push(`/checkout/pay/${rd.orderId}`); } },
  });
  rzp.open();
}
