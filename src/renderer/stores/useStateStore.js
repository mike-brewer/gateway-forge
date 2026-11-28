import { create } from "zustand";
import { shallow } from "zustand/shallow";



// M-5 fix: monotonic counter used to detect concurrent updateUI/updateLayout
// calls.  After each await, if the counter has advanced (a newer call started),
// we discard this call's server response so the more-recent optimistic state is
// never overwritten by a stale server round-trip.
let _stateUpdateSeq = 0;

export const useStateStore = create((set, get) => ({
  state: null,
  isLoaded: false,
  isLoading: false,
  error: null,

  clear: () => {
    set({ state: null, isLoaded: false, isLoading: false, error: null });
  },

  load: async (projectPath, opts={}) => {
    if (opts.refresh) {
      set({ isLoaded: false, isLoading: false, error: null });
    };

    if (!opts?.refresh && (get().isLoaded || get().isLoading)) return;

    const api = window?.api;
    if (!api?.state?.get) {
      set({ isLoaded: true, error: "window.api.state.get is not available" });
      return;
    }

    set({ isLoading: true, error: null });

    try {
      const state = await api.state.get(projectPath, opts);
      set({ state, isLoaded: true, isLoading: false, error: null });
    } catch (e) {
      set({ state: null, isLoaded: true, isLoading: false, error: e?.message || "Failed to load state" });
    }
  },

  update: async (patch) => {
    const api = window?.api;
    if (!api?.state?.update) {
      set({ error: "window.api.state.update is not available" });
      return null;
    }

    try {
      const next = await api.state.update(patch);
      if (next?.ok === false) {
        set({ error: next.error || 'Edit blocked by permission guard' });
        return null;
      }
      set({ state: next, error: null });
      return next;
    } catch (e) {
      set({ error: e?.message || "Failed to update state" });
      return null;
    }
  },


  updateUI: async (patch) => {

    const api = window?.api;
    if (!api?.state?.update) {
      set({ error: "window.api.state.update is not available" });
      return null;
    };

    if (!get().state) {
      set({ error: "Cannot updateUI: state is not loaded" });
      return null;
    }

    try {
      // Optimistic update: apply the patch immediately so concurrent calls
      // read the already-patched state rather than the same stale base.
      const mySeq = ++_stateUpdateSeq; // M-5 fix: capture seq before await
      set((s) => ({ state: { ...s.state, ui: { ...s.state?.ui, ...patch } } }));
      const next = await api.state.update({ ui: get().state.ui });
      // If a newer updateUI/updateLayout started while we were awaiting, discard
      // our server response so the more-recent optimistic state isn't overwritten.
      if (_stateUpdateSeq !== mySeq) return get().state;
      if (next?.ok === false) {
        set({ error: next.error || 'Edit blocked by permission guard' });
        return null;
      }
      set({ state: next, error: null });
      return next;
    } catch (e) {
      set({ error: e?.message || "Failed to update state" });
      return null;
    }
  },


  updateLayout: async (index, patch) => {
    const api = window?.api;
    if (!api?.state?.update) {
      set({ error: "window.api.state.update is not available" });
      return null;
    }

    if (!get().state) {
      set({ error: "Cannot updateLayout: state is not loaded" });
      return null;
    }

    try {
      const currentLayouts = get().state.layouts || [];
      const nextLayouts = [...currentLayouts];
      nextLayouts[index] = { ...nextLayouts[index], ...patch };

      // Optimistic update: apply immediately so concurrent calls read patched state.
      const mySeq = ++_stateUpdateSeq; // M-5 fix: capture seq before await
      set((s) => ({ state: { ...s.state, layouts: nextLayouts } }));

      const next = await api.state.update({ layouts: nextLayouts });
      // Discard stale response if a newer call started while we were awaiting.
      if (_stateUpdateSeq !== mySeq) return get().state;
      if (next?.ok === false) {
        set({ error: next.error || 'Edit blocked by permission guard' });
        return null;
      }
      set({ state: next, error: null });
      return next;
    } catch (e) {
      set({ error: e?.message || "Failed to update state" });
      return null;
    }
  },

  setOpenedDocument: async (layoutIndex, entityId, documentId) => {
    const current = get().state?.layouts?.[layoutIndex]?.openedDocuments || {};
    return get().updateLayout(layoutIndex, {
      openedDocuments: { ...current, [entityId]: documentId },
    });
  },

  reset: async () => {
    const api = window?.api;
    if (!api?.state?.reset) {
      set({ error: "window.api.state.reset is not available" });
      return null;
    }

    try {
      const next = await api.state.reset();
      set({ state: next, error: null });
      return next;
    } catch (e) {
      set({ error: e?.message || "Failed to reset state" });
      return null;
    }
  },
}));




export function useUIState() {
  return useStateStore((s) => s.state?.ui, shallow);
}

export function useLayoutState(layoutIndex) {
  return useStateStore((s) => s.state?.layouts?.[layoutIndex]);
}
