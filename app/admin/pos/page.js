"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BillSheet from "@/components/admin/pos/BillSheet";
import ManagerApproval from "@/components/admin/pos/ManagerApproval";
import OpenTill from "@/components/admin/pos/OpenTill";
import RecentBills from "@/components/admin/pos/RecentBills";
import TakePayment, { keepWay, lastWay } from "@/components/admin/pos/TakePayment";
import TillSearch from "@/components/admin/pos/TillSearch";
import { newKey, queryString, send, useApi, useSettled } from "@/components/console/api";
import { Button, buttonClass, Loaded, PageHead, Panel, useNote } from "@/components/console/kit";
import Icon from "@/components/console/Icon";
import { useOutlet } from "@/components/console/outlet";
import { formatINR } from "@/lib/menu";

const EMPTY = { lines: [], discountPct: 0, discountCode: "", customerPhone: "" };
const asked = (branchId, bill) => ({
  branchId, discountPct: bill.discountPct, discountCode: bill.discountCode, customerPhone: bill.customerPhone,
  lines: bill.lines.map(({ id, name, qty, size, milk }) => ({ id, name, qty, size, milk })),
});
const keep = (branchId, bill) => { try { sessionStorage.setItem(`cravely:bill:${branchId}`, JSON.stringify(bill)); } catch { /* private window */ } };

function Till({ data, branchId, reload, head }) {
  const [bill, setBill] = useState(EMPTY);
  const [view, setView] = useState(null); // the bill with the prices of the server, and which bill it belongs to
  const [error, setError] = useState("");
  const [paying, setPaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [approval, setApproval] = useState({});
  const [sold, setSold] = useState(null);
  const [panel, setPanel] = useState("");
  const [way, setWay] = useState("cash");
  const [note, say] = useNote();
  const pictures = useMemo(() => Object.fromEntries(data.items.map((i) => [i.id, i.img])), [data]);
  useEffect(() => { setWay(lastWay()); }, []);
  const attempt = useRef({ sign: "", key: "" });

  useEffect(() => { try { const kept = JSON.parse(sessionStorage.getItem(`cravely:bill:${branchId}`)); if (kept?.lines) setBill(kept); } catch { /* nothing kept */ } }, [branchId]);
  const change = useCallback((next) => setBill((b) => { const n = { ...b, ...(typeof next === "function" ? next(b) : next) }; keep(branchId, n); return n; }), [branchId]);

  const sign = JSON.stringify(asked(branchId, bill));
  const settled = useSettled(sign, 200);
  useEffect(() => {
    const body = JSON.parse(settled);
    if (!body.lines.length) { setView(null); return; }
    const stop = new AbortController();
    send("/api/pos/quote", { body, signal: stop.signal }).then((v) => { setView({ ...v, sign: settled }); setError(""); }, (e) => { if (e.name !== "AbortError") setError(e.message); });
    return () => stop.abort();
  }, [settled]);
  const stale = view?.sign !== sign;

  const add = (item, { size, milk, unit }) => change((b) => {
    const key = `${item.id}|${size}|${milk}`, there = b.lines.find((l) => l.key === key);
    return { lines: there ? b.lines.map((l) => (l.key === key ? { ...l, qty: Math.min(50, l.qty + 1) } : l)) : [...b.lines, { key, id: item.id, name: item.name, size, milk, unit, qty: 1 }] };
  });
  const setQty = (key, qty) => change((b) => ({ lines: qty > 0 ? b.lines.map((l) => (l.key === key ? { ...l, qty } : l)) : b.lines.filter((l) => l.key !== key) }));
  const clear = () => { change(EMPTY); setView(null); setError(""); setApproval({}); };

  async function charge({ method }) {
    if (busy) return;
    setBusy(true); setError("");
    // The same try keeps its key, so a lost answer or a second tap never makes a second bill.
    const now = `${sign}|${method}|${view.total}`;
    if (attempt.current.sign !== now) attempt.current = { sign: now, key: newKey() };
    try {
      const sale = await send("/api/pos/orders", { body: { ...asked(branchId, bill), paymentMethod: method, total: view.total, key: attempt.current.key, ...approval } });
      attempt.current = { sign: "", key: "" };
      setPaying(false); setPanel(""); setSold(sale); clear();
    } catch (e) {
      setError(e.message);
      if (e.data?.bill) { setView({ ...e.data.bill, sign }); setPaying(false); }
      if (e.data?.code === "SHIFT_CLOSED") { setPaying(false); reload(); }
    } finally { setBusy(false); }
  }

  const counts = {};
  for (const l of bill.lines) counts[l.id] = (counts[l.id] || 0) + l.qty;
  const sheet = <BillSheet bill={bill} view={view} limit={data.discountLimit} stale={stale} error={paying ? "" : error} pictures={pictures} way={way} onWay={(w) => { setWay(w); keepWay(w); }}
    onQty={setQty} onChange={change} onCharge={() => { setError(""); setPaying(true); }} onClear={clear} onRecent={() => setPanel("recent")} />;
  const items = bill.lines.reduce((n, l) => n + l.qty, 0);

  return (
    <>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">{head}<TillSearch menu={data} counts={counts} onAdd={add} /></div>
        {/* Starts level with the page title, so the whole bill and its Charge button fit on screen. */}
        <aside aria-label="Bill" className="sheet sticky top-[92px] hidden max-h-[calc(100dvh-108px)] min-h-[480px] flex-col lg:flex">{sheet}</aside>
      </div>
      {items > 0 && (
        <div className="sticky bottom-4 z-20 mt-5 lg:hidden">
          <Button className="w-full !min-h-14 justify-between !px-5 text-base shadow-pop" onClick={() => setPanel("bill")}><span>{items} item{items === 1 ? "" : "s"}</span><span className="tabular-nums">See bill {view ? formatINR(view.total) : ""}</span></Button>
        </div>
      )}
      <Panel open={panel === "bill"} onClose={() => setPanel("")} title="This bill"><div className="-mx-6 flex min-h-full flex-col">{panel === "bill" && sheet}</div></Panel>
      <Button tone="quiet" className="mt-6 lg:hidden" onClick={() => setPanel("recent")}>Recent bills</Button>

      <TakePayment open={paying} total={view?.total || 0} busy={busy} error={paying ? error : ""} method={way} onMethod={setWay} onTake={charge} onClose={() => setPaying(false)}
        ready={!view?.needsApproval || !!(approval.approverId && approval.pin)}>
        {paying && view?.needsApproval && <ManagerApproval branchId={branchId} cap="till.discount.over" value={approval} onChange={setApproval} />}
      </TakePayment>

      <Panel small open={!!sold} onClose={() => setSold(null)} title="" footer={sold && <>
        {data.printTicket && <a className={buttonClass("plain")} href={`/print/kot/${sold.id}`} target="_blank" rel="noreferrer">Kitchen ticket</a>}
        <a className={buttonClass("plain")} href={`/print/invoice/${sold.id}`} target="_blank" rel="noreferrer">Print bill</a><Button autoFocus onClick={() => setSold(null)}>Next guest</Button></>}>
        {sold && (
          <div className="pb-2 text-center">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-green-50 text-green-700"><Icon name="check" size={32} /></span>
            <p className="mt-5 font-serif text-[42px] leading-none tabular-nums">{formatINR(sold.total)}</p>
            <p className="mt-2 text-muted">Paid. Order <b className="text-ink">{sold.orderNo}</b></p>
            {sold.points > 0 && <p className="mt-1 text-sm text-muted">{sold.customer} earned {sold.points} points.</p>}
          </div>
        )}
      </Panel>
      <RecentBills open={panel === "recent"} branchId={branchId} onClose={() => setPanel("")} onVoided={say} />
      {note}
    </>
  );
}

export default function TillPage() {
  const [branchId, picker] = useOutlet();
  const till = useApi(branchId ? `/api/pos/bill${queryString({ branchId })}` : null, { every: 60_000 });
  const head = <PageHead title="Till">{picker}</PageHead>;
  // With a shift open the title sits in the menu column, beside the bill.
  return (
    <div data-wide>
      {!till.data?.shiftOpen && head}
      <Loaded of={till}>
        {(data) => (data.shiftOpen ? <Till key={data.branch.id} data={data} branchId={data.branch.id} reload={till.reload} head={head} /> : <OpenTill branchId={data.branch.id} onDone={till.reload} />)}
      </Loaded>
    </div>
  );
}
