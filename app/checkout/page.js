"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { payWithRazorpay } from "@/components/diner/table/payment";
import TableBanner from "@/components/diner/table/TableBanner";
import { primary } from "@/components/diner/table/TableFrame";
import AppShell from "@/components/AppShell";
import { useBrand, useCart } from "@/components/Providers";
import { formatINR } from "@/lib/menu";
import { bagOf } from "@/modules/menu/merch";

export default function CheckoutPage() {
  return <Suspense fallback={<AppShell nav={false} />}><Checkout /></Suspense>;
}

// One bag at a time. Shop goods are picked up at the counter, so they have no table and no kitchen note.
function Checkout() {
  const bag = bagOf(useSearchParams().get("bag"));
  const shop = bag === "shop";
  const bagPage = shop ? "/cart?bag=shop" : "/cart";
  const here = `/login?next=${encodeURIComponent(shop ? "/checkout?bag=shop" : "/checkout")}`;
  const router = useRouter();
  const { status } = useSession();
  const { lines, table: seat, refreshCart, cartVersion, cartNote, ready } = useCart(bag);
  const table = shop ? null : seat;
  const { brand } = useBrand();
  const [pay, setPay] = useState("counter");
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");
  const [promo, setPromo] = useState("");
  const [applied, setApplied] = useState(null);
  const [promoMsg, setPromoMsg] = useState("");
  const [points, setPoints] = useState(0);
  const [rewards, setRewards] = useState([]);
  const [redeem, setRedeem] = useState(null);
  const [guestPhone, setGuestPhone] = useState("");
  const [guestName, setGuestName] = useState("");
  const [quote, setQuote] = useState(null);
  const [draft, setNote] = useState(null);
  const note = draft ?? cartNote;
  const serial = useRef(0);
  const phoneInput = useRef(null);
  const pending = useRef(null);

  const isGuest = status === "unauthenticated";

  useEffect(() => {
    if (status !== "authenticated") return;
    fetch("/api/me").then((r) => (r.ok ? r.json() : null)).then((d) => d && setPoints(d.points || 0)).catch(() => {});
    fetch("/api/rewards").then((r) => (r.ok ? r.json() : [])).then(setRewards).catch(() => {});
  }, [status]);

  async function loadQuote(next = {}) {
    const request = ++serial.current;
    const res = await fetch("/api/orders/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bag, payment: next.payment || pay,
        promo: next.promo !== undefined ? next.promo : applied?.code,
        rewardId: next.rewardId !== undefined ? next.rewardId : redeem?.id,
        ...(shop ? {} : { tableId: table?.id || null }),
        fulfilment: table ? "dinein" : "pickup",
      }),
    });
    const data = await res.json();
    if (request !== serial.current) return null;
    if (!res.ok) {
      setQuote(null);
      setError(data.error || "Could not price this bag.");
      return null;
    }
    setQuote(data);
    setError("");
    return data;
  }

  useEffect(() => {
    if (status === "loading" || !lines.length || !ready) return;
    pending.current = null;
    setQuote(null);
    loadQuote().catch(() => setError("Could not price this bag."));
  }, [status, ready, cartVersion, table?.id, lines.length, pay, applied?.code, redeem?.id]);

  async function applyPromo() {
    const code = promo.trim();
    if (!code) return;
    setPromoMsg("");
    const res = await fetch("/api/discounts/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const data = await res.json();
    if (data.valid) {
      setApplied({ code: data.code, percent: data.percent });
      setPromoMsg(`${data.code} takes ${data.percent}% off.`);
      setPromo("");
    } else {
      setApplied(null);
      setPromoMsg("That code isn't valid.");
    }
  }

  async function placeOrder() {
    if (!lines.length || placing || !quote) return;
    setPlacing(true);
    setError("");
    if (isGuest && !/^(?:91)?\d{10}$/.test(guestPhone.replace(/\D/g, ""))) {
      phoneInput.current?.focus();
      setError("Enter your 10-digit mobile number to order as a guest.");
      setPlacing(false);
      return;
    }
    try {
      let payload = pending.current;
      if (!payload) {
        let version = quote.cartVersion;
        if (note !== (quote.note || "")) {
          const saved = await fetch("/api/cart", {
            method: "PATCH", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ bag, op: "note", expectedVersion: version, line: { note } }),
          });
          const kept = await saved.json();
          if (!saved.ok) {
            await refreshCart();
            throw new Error(kept.error || "Couldn’t save your note.");
          }
          version = kept.version;
        }
        const fresh = await loadQuote();
        if (!fresh) { setPlacing(false); return; }
        if (fresh.issues?.length || JSON.stringify(fresh.lines) !== JSON.stringify(quote.lines) || fresh.cartVersion !== version || fresh.totalPaise !== quote.totalPaise || fresh.table !== quote.table) {
          await refreshCart();
          throw new Error("Your bag changed. Check the items and total before placing your order.");
        }
        payload = {
          bag, quoteId: fresh.quoteId, payment: isGuest ? "counter" : pay,
          ...(isGuest ? { guest: { phone: guestPhone, name: guestName } } : {}),
        };
        pending.current = payload;
      }
      if (!isGuest && pay === "online") {
        const rz = await fetch("/api/payments/razorpay/order", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": payload.quoteId },
          body: JSON.stringify(payload),
        });
        const rd = await rz.json();
        if (!rz.ok) {
          if (rd.orderId) return router.push(`/checkout/pay/${rd.orderId}`);
          pending.current = null;
          throw new Error(rd.error || "Online payment is unavailable.");
        }
        await payWithRazorpay(rd, { brand, router, refreshCart, setError, setPlacing })
          .catch(() => router.push(`/checkout/pay/${rd.orderId}`));
        return;
      }
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": payload.quoteId },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        pending.current = null;
        if (res.status === 401) return router.replace(here);
        throw new Error(data.error || "Could not place order");
      }
      await refreshCart().catch(() => {});
      router.push(`/order/${encodeURIComponent(data.id)}`);
    } catch (e) {
      setError(pending.current ? "Connection lost. Retry to check this order, or open your table." : e.message);
      setPlacing(false);
    }
  }

  if (status === "loading" || !ready) {
    return <AppShell nav={false}><div className="grid min-h-[60vh] place-items-center text-sm text-muted">Loading…</div></AppShell>;
  }

  if (!lines.length && !placing) return <AppShell nav={false}><div className="px-6 py-16">
    <h1 className="mb-5 text-3xl">Your bag is empty</h1><Link href={shop ? "/shop" : table ? "/table" : "/menu"} className={primary}>{shop ? "Open the shop" : table ? "View my table" : "Browse menu"}</Link>
  </div></AppShell>;
  const total = quote?.total ?? 0;

  return (
    <AppShell nav={false}>
      <fieldset disabled={placing} className="table-flow min-w-0" style={{paddingBottom: "calc(10rem + env(safe-area-inset-bottom))"}}>
        <div className="flex items-center gap-3 border-b border-line bg-white px-4 py-3">
          <button aria-label="Back to bag" onClick={() => router.push(bagPage)} className="grid h-10 w-10 place-items-center rounded-full bg-canvas text-lg">←</button>
          <h1 className="text-[17px] font-bold">Checkout</h1>
        </div>

        {table && <div className="mx-4 mt-3"><TableBanner /></div>}
        {shop && <p className="mx-4 border-b border-line py-4 text-sm">Pick this up at the counter. It stays apart from any food you order.</p>}
        <section className="mx-4 border-b border-line py-4">
          <div className="mb-2 flex items-center justify-between"><h2 className="text-xl font-semibold">Your order</h2><Link href={bagPage} className="py-3 text-sm underline">Edit bag</Link></div>
          {lines.map(line => <div key={line.key} className="flex justify-between gap-3 py-1 text-sm">
            <span>{line.qty} × {line.name}<span className="block text-xs text-muted">{[line.size, line.milk].filter(Boolean).join(" · ")}</span></span>
            <b>{formatINR(line.qty * line.unit)}</b>
          </div>)}
        </section>
        {isGuest && (
          <Card title="Ordering as a guest">
            <div className="py-3">
              <p className="text-[12.5px] text-muted">
                No account needed. Pay at the counter.{" "}
                {quote?.onlineAvailable && <Link href={here} className="font-bold text-brand-dark">Sign in to pay online</Link>}
              </p>
              <label className="mt-4 block text-sm font-medium" htmlFor="guest-phone">Mobile number</label>
              <input id="guest-phone" ref={phoneInput} required type="tel" inputMode="numeric" autoComplete="tel" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)}
                placeholder="10-digit number" className="mt-2.5 w-full rounded-xl border border-line px-3.5 py-3 text-[14px] outline-none focus:border-brand" />
              <input aria-label="Name (optional)" autoComplete="name" value={guestName} onChange={(e) => setGuestName(e.target.value)}
                placeholder="Name (optional)" className="mt-2 w-full rounded-xl border border-line px-3.5 py-3 text-[14px] outline-none focus:border-brand" />
            </div>
          </Card>
        )}

        {!isGuest && (quote?.onlineAvailable || pay === "online") && <Card title="Payment">
          <button aria-pressed={pay === "counter"} onClick={() => setPay("counter")} className={`flex w-full items-center gap-3 px-3.5 py-3 text-left text-[13.5px] font-semibold`}>
            Pay at the counter
            <span className="ml-auto grid h-[18px] w-[18px] place-items-center rounded-full border-2 border-brand">
              {pay === "counter" && <span className="h-2.5 w-2.5 rounded-full bg-brand" />}
            </span>
          </button>
          {!isGuest && (
            <button aria-pressed={pay === "online"} onClick={() => setPay("online")} className="flex w-full items-center gap-3 border-t border-line px-3.5 py-3 text-left text-[13.5px] font-semibold">
              Pay online
              <span className="ml-auto grid h-[18px] w-[18px] place-items-center rounded-full border-2 border-brand">
                {pay === "online" && <span className="h-2.5 w-2.5 rounded-full bg-brand" />}
              </span>
            </button>
          )}
        </Card>}

        {rewards.length > 0 && (
          <Card title={`Redeem points · you have ${points}`}>
            <div className="flex flex-col gap-2 p-3.5">
              {rewards.map((rw) => {
                const afford = points >= rw.cost;
                const sel = redeem?.id === rw.id;
                return (
                  <button key={rw.id} disabled={!afford} onClick={() => setRedeem(sel ? null : rw)}
                    className={`flex items-center gap-3 rounded-xl border p-3 text-left text-[13px] ${sel ? "border-brand bg-brand-tint" : "border-line"} ${afford ? "" : "opacity-45"}`}>
                    <div className="flex-1">
                      <div className="font-semibold">{rw.title}</div>
                      <div className="text-[11.5px] text-muted">{rw.type === "discount" ? `${formatINR(rw.amount)} off` : `Free ${rw.itemName}`} · {rw.cost} pts</div>
                    </div>
                    {sel && <span className="text-[12px] font-bold text-brand-dark">Selected</span>}
                  </button>
                );
              })}
            </div>
          </Card>
        )}

        <details className="mx-4 border-b border-line py-2"><summary className="cursor-pointer py-3 text-sm font-semibold">{applied ? "Promo · " + applied.code : "Have a promo code?"}</summary>
          <div className="flex gap-2 py-3">
            <input
              aria-label="Promo code" value={promo}
              onChange={(e) => setPromo(e.target.value.toUpperCase())}
              placeholder="e.g. WELCOME10"
              className="flex-1 rounded-xl border border-line px-3.5 py-2.5 text-[13px] uppercase outline-none focus:border-brand"
            />
            <button onClick={() => applyPromo().catch(() => setPromoMsg("Couldn’t check this code. Try again."))} className="rounded-xl bg-brand-tint px-4 text-[13px] font-bold text-brand-dark">Apply</button>
          </div>
          {promoMsg && (
            <div className={`px-3.5 pb-3 text-[12px] font-semibold ${applied ? "text-emerald-800" : "text-error"}`}>{promoMsg}</div>
          )}
        </details>

        {!shop && <Card title="Kitchen note">
          <div className="py-3">
            <textarea aria-label="Kitchen note" value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} rows={2} placeholder="Optional note for the kitchen" className="w-full rounded-xl border border-line px-3 py-2 text-[13px]" />
          </div>
        </Card>}

        <div className="px-4 pt-2">
          <Row label="Subtotal" value={formatINR(quote?.subtotal || 0)} />
          <Row label="Taxes & charges" value={formatINR(quote?.tax || 0)} />
          {quote?.loyaltyDiscount > 0 && <Row label="Points redeemed" value={`−${formatINR(quote.loyaltyDiscount)}`} green />}
          <Row label="App reward" value={`−${formatINR(quote?.reward || 0)}`} green />
          {(quote?.discount || 0) > 0 && <Row label={`Promo ${applied?.code || ""}`} value={`−${formatINR(quote.discount)}`} green />}
          <div className="mt-1.5 flex justify-between border-t border-dashed border-line pt-3 text-base font-extrabold">
            <span>Total</span><span>{formatINR(total)}</span>
          </div>
        </div>
      </fieldset>
      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-[480px] border-t border-line bg-white px-4 pt-3" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        {error && <p role="alert" className="mb-2 text-sm font-medium text-error">{error} {!quote && <button className="underline" onClick={() => loadQuote().catch(() => setError("Check your connection."))}>Retry</button>}</p>}
        <button onClick={placeOrder} disabled={!quote || placing || !lines.length} className={primary}>
          {placing ? "Placing order…" : !quote ? "Checking total…" : pay === "online" && !isGuest ? `Pay ${formatINR(total)} online` : `Place order · ${formatINR(total)}`}
        </button>
        {(isGuest || pay === "counter") && <p className="mt-2 text-center text-xs text-muted">{shop ? "Pay when you pick it up." : "Pay at the counter to start preparation."}</p>}
      </div>
    </AppShell>
  );
}

function Card({ title, children }) {
  return (
    <div className="mx-4 border-b border-line py-3">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </div>
  );
}
function Row({ label, value, green }) {
  return (
    <div className="flex justify-between py-1.5 text-sm tabular-nums text-ink">
      <span>{label}</span>
      <span className={green ? "font-semibold text-emerald-800" : ""}>{value}</span>
    </div>
  );
}
