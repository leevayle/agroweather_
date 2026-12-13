import { useCallback, useEffect, useRef, useState } from "react";

// A small stale-while-revalidate cache. Last good data is kept in
// localStorage, so screens open instantly and still show something
// when the network or the free-tier server is slow.

const PREFIX = "aw.q.";
const inflight = new Map();
// Admin data (names, emails) is kept in memory only, never written to the browser.
const memory = new Map();
const isPrivate = (key) => key.startsWith("admin:");

function read(key) {
  if (isPrivate(key)) return memory.get(key) || null;
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function write(key, value) {
  if (isPrivate(key)) { memory.set(key, { t: Date.now(), v: value }); return; }
  try { localStorage.setItem(PREFIX + key, JSON.stringify({ t: Date.now(), v: value })); } catch { /* full or blocked */ }
}

export function clearCache() {
  memory.clear();
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
}

export function useQuery(key, fetcher, { staleMs = 30000, refreshMs = 0, enabled = true } = {}) {
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;

  const [state, setState] = useState(() => {
    const hit = key ? read(key) : null;
    return { data: hit ? hit.v : null, at: hit ? hit.t : 0, error: null, fetching: false };
  });
  const keyRef = useRef(key);

  const run = useCallback(async () => {
    if (!key) return;
    setState((s) => ({ ...s, fetching: true, error: null }));
    let promise = inflight.get(key);
    if (!promise) {
      promise = Promise.resolve().then(() => fetchRef.current());
      inflight.set(key, promise);
      promise.finally(() => inflight.delete(key)).catch(() => {});
    }
    try {
      const value = await promise;
      if (keyRef.current !== key) return;
      write(key, value);
      setState({ data: value, at: Date.now(), error: null, fetching: false });
    } catch (error) {
      if (keyRef.current !== key) return;
      setState((s) => ({ ...s, error, fetching: false }));
    }
  }, [key]);

  // Key change: load cached copy, revalidate if old.
  useEffect(() => {
    keyRef.current = key;
    if (!key || !enabled) return;
    const hit = read(key);
    setState({ data: hit ? hit.v : null, at: hit ? hit.t : 0, error: null, fetching: false });
    if (!hit || Date.now() - hit.t > staleMs) run();
  }, [key, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  // Optional polling that pauses while the tab is hidden.
  useEffect(() => {
    if (!refreshMs || !key || !enabled) return undefined;
    const tick = () => { if (document.visibilityState === "visible") run(); };
    const id = setInterval(tick, refreshMs);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - (read(key)?.t || 0) > refreshMs) run();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVisible); };
  }, [refreshMs, key, enabled, run]);

  const mutate = useCallback((updater) => {
    setState((s) => {
      const next = typeof updater === "function" ? updater(s.data) : updater;
      if (key) write(key, next);
      return { ...s, data: next };
    });
  }, [key]);

  return {
    data: state.data,
    error: state.error,
    updatedAt: state.at,
    loading: Boolean(key) && enabled && state.data === null && !state.error,
    refreshing: state.fetching,
    refetch: run,
    mutate,
  };
}
