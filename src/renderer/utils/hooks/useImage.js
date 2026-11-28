// src/renderer/hooks/useImage.js
import { useEffect, useMemo, useRef, useState } from "react";

const api = window.api;

/**
 * Simple in-memory cache:
 * relFiles -> { url, refs, lastUsed }
 */
const imageCache = new Map();

/**
 * Optional: keep cache from growing forever
 */
const MAX_CACHE_ITEMS = 200;

function touch(relFiles) {
  const v = imageCache.get(relFiles);
  if (v) v.lastUsed = Date.now();
}

function evictIfNeeded() {
  if (imageCache.size <= MAX_CACHE_ITEMS) return;

  // evict least-recently-used-ish
  const entries = Array.from(imageCache.entries());
  entries.sort((a, b) => (a[1].lastUsed || 0) - (b[1].lastUsed || 0));

  const toRemove = Math.max(1, Math.floor(MAX_CACHE_ITEMS * 0.1));
  for (let i = 0; i < toRemove; i++) {
    const [key, val] = entries[i] || [];
    if (!key || !val) continue;
    try { URL.revokeObjectURL(val.url); } catch {}
    imageCache.delete(key);
  }
}

/**
 * useImage(relFiles, opts?)
 *
 * Returns:
 *  { src, isLoading, error, refresh }
 *
 * - relFiles is relative to <project>/files (POSIX), e.g. "images/a.png"
 * - src is a blob URL suitable for <img src="...">
 */
export function useImage(relFiles, opts = {}) {
  const { enabled = true } = opts;

  const key = useMemo(() => (typeof relFiles === "string" ? relFiles.trim() : ""), [relFiles]);

  const [src, setSrc] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  // used to ignore stale async completions
  const reqIdRef = useRef(0);

  const refresh = useMemo(() => {
    return async () => {
      const k = key;
      if (!enabled || !k) {
        setSrc(null);
        setIsLoading(false);
        setError(null);
        return;
      }

      // If cached, just bump refs and return immediately
      const cached = imageCache.get(k);
      if (cached?.url) {
        cached.refs = (cached.refs || 0) + 1;
        cached.lastUsed = Date.now();
        setSrc(cached.url);
        setIsLoading(false);
        setError(null);
        return;
      }

      const myReqId = ++reqIdRef.current;
      setIsLoading(true);
      setError(null);

      try {
        // 1. Try reading from local disk (works when canStoreLocally=true)
        const res = await api.files?.read(k);

        // Ignore if a newer request happened
        if (reqIdRef.current !== myReqId) return;

        if (res?.ok) {
          const u8 = res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array(res.bytes);
          const blob = new Blob([u8], { type: res.mime || "application/octet-stream" });
          const url = URL.createObjectURL(blob);

          imageCache.set(k, { url, refs: 1, lastUsed: Date.now() });
          evictIfNeeded();

          setSrc(url);
          setIsLoading(false);
          setError(null);
          return;
        }

        throw new Error(res?.error || "Failed to read image");
      } catch (e) {
        if (reqIdRef.current !== myReqId) return;
        setSrc(null);
        setIsLoading(false);
        setError(e?.message || String(e));
      }
    };
  }, [key, enabled]);

  useEffect(() => {
    // load on mount / key change
    refresh();

    // cleanup: decrement refcount for previous key
    return () => {
      const k = key;
      if (!k) return;

      const cached = imageCache.get(k);
      if (!cached) return;

      cached.refs = Math.max(0, (cached.refs || 1) - 1);
      cached.lastUsed = Date.now();

      // If nobody is using it, free it (or keep it and let eviction handle it)
      // Pick one behavior. I recommend keeping it for reuse:
      // If you prefer immediate cleanup, uncomment below.
      /*
      if (cached.refs === 0) {
        try { URL.revokeObjectURL(cached.url); } catch {}
        imageCache.delete(k);
      }
      */
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]); // intentionally not including refresh (stable via useMemo)

  return { src, isLoading, error, refresh };
}
