// src/state/useConfigStore.js
import { create } from "zustand";







export const useConfigStore = create((set, get) => ({
  config: null,
  isLoaded: false,
  isLoading: false,
  error: null,

  clear: () => set({ config: null, isLoaded: false, isLoading: false, error: null }),

  // Fetch once at startup
  load: async () => {
    if (get().isLoaded || get().isLoading) return;

    const api = window?.api;
    const cfg = api?.config;
    if (!cfg || typeof cfg.get !== "function") {
      set({
        isLoaded: true,
        isLoading: false,
        error: "window.api.config.get is not available (preload not wired?)",
      });
      return;
    }

    set({ isLoading: true, error: null });

    try {
      const config = await cfg.get();
      set({ config, isLoaded: true, isLoading: false, error: null });
    } catch (e) {
      set({
        config: null,
        isLoaded: true,
        isLoading: false,
        error: e?.message || "Failed to load config",
      });
    }
  },

  // Persist patch to disk via main process
  update: async (patch) => {
    const api = window?.api;
    const cfg = api?.config;
    if (!cfg || typeof cfg.update !== "function") {
      set({ error: "window.api.config.update is not available" });
      return null;
    }

    try {
      const next = await cfg.update(patch);
      set({ config: next, error: null });
      return next;
    } catch (e) {
      set({ error: e?.message || "Failed to update config" });
      return null;
    }
  },

  // Convenience getters
  get: (key, fallback = null) => {
    const c = get().config;
    if (!c) return fallback;
    return c[key] !== undefined ? c[key] : fallback;
  },
}));
