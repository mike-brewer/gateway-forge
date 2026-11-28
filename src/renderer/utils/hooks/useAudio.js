import { useEffect, useMemo, useRef, useState } from "react";

const api = window.api;

/**
 * relFiles -> { url, refs, lastUsed }
 */
const audioCache = new Map();
const MAX_CACHE_ITEMS = 150;

function evictIfNeeded() {
  if (audioCache.size <= MAX_CACHE_ITEMS) return;

  const entries = Array.from(audioCache.entries());
  entries.sort((a, b) => (a[1].lastUsed || 0) - (b[1].lastUsed || 0));

  const toRemove = Math.max(1, Math.floor(MAX_CACHE_ITEMS * 0.15));
  for (let i = 0; i < toRemove; i++) {
    const [key, val] = entries[i] || [];
    if (!key || !val) continue;
    try { URL.revokeObjectURL(val.url); } catch {}
    audioCache.delete(key);
  }
}

/**
 * useAudio(relFiles, opts?)
 *
 * relFiles: "audio/music.mp3" (relative to <project>/files)
 *
 * returns:
 *  { src, isLoading, error, refresh }
 *
 * src is a blob URL usable by:
 *   <audio src={src} />
 *   audioEngine.load({ src })
 */
export function useAudio(relFiles, opts = {}) {
  const { enabled = true } = opts;

  const key = useMemo(
    () => (typeof relFiles === "string" ? relFiles.trim() : ""),
    [relFiles]
  );

  const [src, setSrc] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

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

      // ---- cache hit ----
      const cached = audioCache.get(k);
      if (cached?.url) {
        cached.refs = (cached.refs || 0) + 1;
        cached.lastUsed = Date.now();
        setSrc(cached.url);
        setIsLoading(false);
        setError(null);
        return;
      }

      // ---- load from disk ----
      const myReqId = ++reqIdRef.current;
      setIsLoading(true);
      setError(null);

      try {
        const res = await api.files?.read(k);
        if (reqIdRef.current !== myReqId) return;

        if (!res?.ok) throw new Error(res?.error || "Failed to read audio");

        const u8 =
          res.bytes instanceof Uint8Array
            ? res.bytes
            : new Uint8Array(res.bytes);

        const blob = new Blob([u8], {
          type: res.mime || "audio/mpeg",
        });

        const url = URL.createObjectURL(blob);

        audioCache.set(k, {
          url,
          refs: 1,
          lastUsed: Date.now(),
        });

        evictIfNeeded();

        setSrc(url);
        setIsLoading(false);
        setError(null);
      } catch (e) {
        if (reqIdRef.current !== myReqId) return;
        setSrc(null);
        setIsLoading(false);
        setError(e?.message || String(e));
      }
    };
  }, [key, enabled]);

  useEffect(() => {
    refresh();

    return () => {
      const k = key;
      if (!k) return;

      const cached = audioCache.get(k);
      if (!cached) return;

      cached.refs = Math.max(0, (cached.refs || 1) - 1);
      cached.lastUsed = Date.now();

      // keep in cache for reuse (same as useImage)
      // If you want aggressive cleanup:
      /*
      if (cached.refs === 0) {
        try { URL.revokeObjectURL(cached.url); } catch {}
        audioCache.delete(k);
      }
      */
    };
  }, [key, enabled]); // intentional

  return { src, isLoading, error, refresh };
}
