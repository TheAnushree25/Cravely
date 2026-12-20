import { getCurrentTenant } from "@/lib/tenant";
import { currentDiner } from "@/modules/access/guard";
import { authorizeOrder } from "@/modules/tracking/access";
import { trackingSnapshot } from "@/modules/tracking/snapshot";
import { watchOrder } from "@/modules/tracking/stream";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const AGAIN = 20_000; // also without a change: "taking longer" depends on the clock, and it keeps the line open
const LONGEST = 30 * 60_000; // the browser simply connects again

// Live updates for one order. When this can't serve another phone it says 503 and the page
// asks every few seconds instead.
export async function GET(req, { params }) {
  const { id } = await params;
  const tenant = await getCurrentTenant();
  const diner = tenant && (await currentDiner(tenant.id));
  const read = () => authorizeOrder({ tenantId: tenant.id, orderId: id, userId: diner?.id, purpose: "track" });
  const order = tenant && (await read());
  if (!order) return new Response("Not found.", { status: 404 });

  const text = new TextEncoder();
  let controller, unwatch, again, end, reading = false, closed = false;
  function stop() {
    if (closed) return;
    closed = true;
    unwatch?.();
    clearInterval(again);
    clearTimeout(end);
    req.signal.removeEventListener("abort", stop);
    try { controller?.close(); } catch { /* the phone is already gone */ }
  }
  function show(current) {
    if (closed) return;
    if (!current) return stop();
    controller.enqueue(text.encode(`id: ${current.version}\nevent: snapshot\ndata: ${JSON.stringify(trackingSnapshot(current))}\n\n`));
    if (["completed", "cancelled"].includes(current.status)) stop();
  }
  async function refresh() {
    if (reading || closed) return;
    reading = true;
    try { show(await read()); } catch { stop(); } finally { reading = false; }
  }
  unwatch = watchOrder(order, refresh);
  if (!unwatch) return new Response("Busy.", { status: 503 });

  const stream = new ReadableStream({
    start(c) {
      controller = c;
      req.signal.addEventListener("abort", stop, { once: true });
      again = setInterval(refresh, AGAIN);
      end = setTimeout(stop, LONGEST);
      show(order);
    },
    cancel: stop,
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "X-Accel-Buffering": "no", "Cache-Control": "private, no-store, no-transform", Connection: "keep-alive" },
  });
}
