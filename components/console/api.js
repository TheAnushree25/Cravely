"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Talks to the app's own API. A refused request throws an Error whose message can be shown
// as it is; `status` and `data` hold the rest of the answer.
export async function send(url, { method = "POST", body, signal } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method, signal, cache: "no-store",
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch (e) {
    if (e?.name === "AbortError") throw e;
    throw new Error("You seem to be offline. Check the connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || "That didn't work. Please try again."), { status: res.status, data });
  return data;
}

// Loads one address and keeps the last good answer on screen while it reloads or fails.
// `every` asks again after that many milliseconds, but only while the page is being looked at.
export function useApi(url, { every = 0 } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: !!url });
  const turn = useRef(0);
  const reload = useCallback(async () => {
    if (!url) return;
    const mine = ++turn.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await send(url, { method: "GET" });
      if (mine === turn.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (mine === turn.current) setState((s) => ({ ...s, error, loading: false }));
    }
  }, [url]);

  useEffect(() => {
    setState((s) => ({ ...s, error: null }));
    reload();
    return () => { turn.current++; };
  }, [reload]);

  useEffect(() => {
    if (!every || !url) return;
    const tick = () => { if (document.visibilityState === "visible") reload(); };
    const timer = setInterval(tick, every);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [every, url, reload]);

  const setData = useCallback((next) => setState((s) => ({ ...s, data: typeof next === "function" ? next(s.data) : next })), []);
  return { ...state, reload, setData };
}

// Runs one change at a time: `run(fn)` returns what fn returned, or null when it failed.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const working = useRef(false);
  const run = useCallback(async (work) => {
    if (working.current) return null;
    working.current = true;
    setBusy(true); setError("");
    try { return (await work()) ?? true; }
    catch (e) { setError(e.message || "That didn't work. Please try again."); return null; }
    finally { working.current = false; setBusy(false); }
  }, []);
  return { busy, error, setError, run };
}

// A retry key for actions that must not happen twice. (randomUUID only exists on https.)
export function newKey() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// Waits until typing stops.
export function useSettled(value, ms = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const t = setTimeout(() => setSettled(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return settled;
}

// "?a=1&b=2" from an object, leaving out what is empty.
export function queryString(fields) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) if (v !== null && v !== undefined && v !== "" && v !== false) q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}
