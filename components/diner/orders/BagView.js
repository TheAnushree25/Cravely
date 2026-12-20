"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { send } from "@/components/console/api";
import Icon from "@/components/console/Icon";
import { Empty, LinkButton, Loading, Photo, Problem } from "@/components/console/kit";
import Alternatives from "@/components/diner/menu/Alternatives";
import { primary } from "@/components/diner/table/TableFrame";
import { PageTop } from "@/components/Header";
import { Stepper } from "@/components/ProductCard";
import { useCart } from "@/components/Providers";
import { pairSuggestions } from "@/lib/foodIntel";
import { formatINR } from "@/lib/menu";
import { formatPaise } from "@/modules/shared/money";
import { readMissed } from "./missed";

function Line({ line, setQty }) {
  return (
    <li className="flex gap-4 py-5">
      <Photo src={line.img} className={`h-20 w-20 rounded-2xl ${line.problem ? "opacity-45 grayscale" : ""}`} />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">{line.name}</p>
        <p className="text-[13px] text-muted">{[line.size !== "Regular" && line.size, line.milk].filter(Boolean).join(" · ")}</p>
        {line.problem ? (
          <div className="mt-1 flex items-center justify-between gap-3 text-[15px]">
            <span className="font-semibold text-error">{line.problem}</span>
            <button type="button" aria-label={`Take out ${line.name}`} onClick={() => setQty(line.key, 0)} className="min-h-11 font-semibold underline underline-offset-4">Take out</button>
          </div>
        ) : (
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-[15px] tabular-nums">{formatINR(line.unit * line.qty)}</span>
            <Stepper name={line.name} qty={line.qty} set={(n) => setQty(line.key, n)} />
          </div>
        )}
      </div>
    </li>
  );
}

// What "order again" couldn't put in, with something else to have. Shown once, until it is closed.
function Missed() {
  const [missed, setMissed] = useState([]);
  useEffect(() => setMissed(readMissed()), []);
  if (!missed.length) return null;
  return (
    <section aria-label="Not added" className="mt-6 rounded-3xl bg-accent-tint px-5 pb-2 pt-5">
      <h2 className="font-sans text-[15px] font-bold">Not everything could be added</h2>
      {missed.map((m, i) => (
        <div key={i} className="mt-3 text-[15px]">
          <p>{m.name}: <span className="text-muted">{m.why}</span></p>
          {m.swaps.length > 0 && <Alternatives title="Instead, perhaps" items={m.swaps} />}
        </div>
      ))}
      <button type="button" onClick={() => { readMissed({ clear: true }); setMissed([]); }} className="min-h-12 text-[15px] font-semibold underline underline-offset-4">OK</button>
    </section>
  );
}

export default function BagView({ bag, items }) {
  const shop = bag === "shop";
  const router = useRouter();
  const { lines, ready, failed, saving, setQty, refreshCart, cartVersion, table, branch, accepting, reason } = useCart(bag);
  const other = useCart(shop ? "food" : "shop");
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  const empty = !lines.length;
  const stop = !accepting ? reason : lines.some((l) => l.problem) ? "Take out what can’t be ordered to go on." : "";
  const askPrice = ready && !failed && !saving && !empty && !stop;

  // What it costs always comes from the server: it knows the taxes and the app reward.
  // Asked again whenever the saved bag is a new version.
  useEffect(() => {
    setQuote(null); setError("");
    if (!askPrice) return;
    let over = false;
    send("/api/orders/quote", { body: { bag, payment: "counter" } }).then((q) => over || setQuote(q), (e) => over || setError(e.message));
    return () => { over = true; };
  }, [askPrice, bag, cartVersion, tries]);

  const home = shop ? "/shop" : "/menu";
  const note = empty ? undefined : shop ? `Pick up at the counter${branch ? ` at ${branch}` : ""}.` : table ? `For table ${table.label} at ${table.branch}.` : branch && `Pickup from ${branch}.`;
  const toOther = other.count > 0 && (
    <Link href={shop ? "/cart" : "/cart?bag=shop"} className="mt-8 flex min-h-14 items-center justify-between gap-4 border-t border-line/60 text-[15px] font-semibold">
      {shop ? "Your food bag" : "Your shop bag"} · {other.count} {other.count === 1 ? "item" : "items"}<Icon name="down" className="-rotate-90" />
    </Link>
  );

  if (!ready || failed || empty) {
    return (
      <AppShell>
        <main className="px-5 pb-12">
          <PageTop title={shop ? "Shop bag" : "Your bag"} home={home} />
          {!ready ? <Loading /> : failed ? <Problem error="Your bag couldn’t be loaded. It is still there." retry={refreshCart} className="mt-6" /> : <>
            <Missed />
            <Empty title="Nothing in here yet" action={<LinkButton href={home}>{shop ? "Open the shop" : "Browse the menu"}</LinkButton>} />
          </>}
          {toOther}
        </main>
      </AppShell>
    );
  }
  const rows = quote && [["Subtotal", quote.subtotalPaise ?? quote.subtotal * 100], ["App reward", -(quote.reward * 100)], ["Taxes", quote.tax * 100]].filter(([, paise]) => paise);
  return (
    <AppShell nav={false} action={<>
      {stop && <p role="status" className="mb-3 text-center text-[15px]">{stop}</p>}
      <button type="button" className={primary} disabled={!quote} onClick={() => router.push(shop ? "/checkout?bag=shop" : "/checkout")}>Checkout</button>
    </>}>
      <main className="px-5 pb-12">
        <PageTop title={shop ? "Shop bag" : "Your bag"} note={note} home={home} />
        <Missed />
        <ul className="mt-3 divide-y divide-line/60">{lines.map((l) => <Line key={l.key} line={l} setQty={setQty} />)}</ul>
        {error ? <Problem error={error} retry={() => setTries((n) => n + 1)} /> : !stop && (
          <dl aria-busy={!quote} className="space-y-2 border-t border-line/60 pt-5 text-[15px] tabular-nums">
            {rows?.map(([label, paise]) => <div key={label} className="flex justify-between text-muted"><dt>{label}</dt><dd>{formatPaise(paise)}</dd></div>)}
            <div className="flex items-baseline justify-between pt-1"><dt className="font-semibold">Total</dt><dd className="font-serif text-[28px] font-medium">{quote ? formatPaise(quote.totalPaise) : <span className="font-sans text-[15px] font-normal text-muted">Adding it up</span>}</dd></div>
          </dl>
        )}
        {!shop && !stop && <div className="mt-10"><Alternatives title="Goes well with it" items={pairSuggestions(lines, items, 2)} /></div>}
        {toOther}
      </main>
    </AppShell>
  );
}
