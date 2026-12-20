"use client";

import { useEffect, useState } from "react";

export function useOrder(id) {
  const [snap, setSnap] = useState(null);
  const [connection, setConnection] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stopped = false, source, poll, busy = false, latest;
    const base = "/api/orders/" + encodeURIComponent(id);
    const abort = new AbortController();
    function stop() {
      stopped = true;
      source?.close();
      clearInterval(poll);
      abort.abort();
    }
    function receive(data, via) {
      if (stopped || (latest && (data.version < latest.version ||
        (data.version === latest.version && data.serverNow < latest.serverNow)))) return;
      latest = data;
      setSnap(data);
      setConnection(via);
      if (via === "live") { clearInterval(poll); poll = null; }
      if (["completed", "cancelled"].includes(data.status)) stop();
    }
    async function load() {
      if (busy || stopped) return;
      busy = true;
      try {
        const res = await fetch(base + "/tracking", { cache: "no-store", signal: abort.signal });
        if (stopped) return;
        if ([401, 403, 404].includes(res.status)) {
          setSnap(null);
          setConnection("denied");
          stop();
          return;
        }
        if (!res.ok) throw new Error();
        receive(await res.json(), source?.readyState === 1 ? "live" : "polling");
      } catch { if (!stopped) setConnection("offline"); }
      finally { busy = false; }
    }
    function fallback() {
      if (stopped || poll) return;
      setConnection("reconnecting");
      load();
      poll = setInterval(load, 5000);
    }
    async function start() {
      await load();
      if (stopped) return;
      try {
        source = new EventSource(base + "/events");
        source.addEventListener("snapshot", e => receive(JSON.parse(e.data), "live"));
        source.onerror = fallback;
      } catch { fallback(); }
    }
    const resume = () => { if (!document.hidden) load(); };
    start();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    };
  }, [id, attempt]);
  return { snap, connection, retry: () => setAttempt(a => a + 1) };
}
