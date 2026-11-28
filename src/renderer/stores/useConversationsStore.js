import { create } from "zustand";
import { canEditProject } from "../utils/permissions";

const EMPTY_ARRAY = Object.freeze([]);
const EMPTY_OBJECT = Object.freeze({});

function normalizeList(list) {
  const byId = {};
  const allIds = [];

  for (const c of Array.isArray(list) ? list : []) {
    if (!c?.id) continue;
    byId[c.id] = c;
    allIds.push(c.id);
  }

  return { byId, allIds };
}

export const useConversationsStore = create((set, get) => ({
  // normalized cache
  byId: EMPTY_OBJECT,   // { [id]: conversation }
  allIds: EMPTY_ARRAY,  // [id, ...] ordered newest-first

  isLoaded: false,
  isLoading: false,
  error: null,

  // ---- helpers ----
  clear: () => set({
    byId: EMPTY_OBJECT,
    allIds: EMPTY_ARRAY,
    isLoaded: false,
    isLoading: false,
    error: null,
  }),

  has:      (id) => !!get().byId[id],
  getLocal: (id) => get().byId[id] ?? null,

  // ---- API ----

  loadAll: async (params = {}) => {
    const api = window?.api?.conversations;
    if (!api?.all) {
      set({ isLoaded: true, isLoading: false, error: "window.api.conversations.all is not available" });
      return [];
    }

    if (!params?.refresh && get().isLoading) return [];

    set({ isLoading: true, error: null });

    try {
      const list = await api.all(params);
      const { byId, allIds } = normalizeList(list);
      set({ byId, allIds, isLoaded: true, isLoading: false, error: null });
      return list;
    } catch (e) {
      set({ isLoaded: true, isLoading: false, error: e?.message ?? "Failed to load conversations" });
      return [];
    }
  },

  fetch: async (id) => {
    if (!id) return null;

    const api = window?.api?.conversations;
    if (!api?.get) {
      set({ error: "window.api.conversations.get is not available" });
      return null;
    }

    try {
      const c = await api.get(id);
      if (!c) return null;

      set((state) => {
        const nextById = { ...state.byId, [id]: c };
        const nextAllIds = state.allIds.includes(id) ? state.allIds : [id, ...state.allIds];
        return { byId: nextById, allIds: nextAllIds, error: null };
      });

      return c;
    } catch (e) {
      set({ error: e?.message ?? "Failed to fetch conversation" });
      return null;
    }
  },

  create: async (data = {}) => {
    if (!canEditProject()) return { ok: false, error: "No edit permission" };

    const api = window?.api?.conversations;
    if (!api?.create) return { ok: false, error: "window.api.conversations.create is not available" };

    try {
      const c = await api.create(data);
      if (!c?.id) return { ok: false, error: "Failed to create conversation" };

      set((state) => ({
        byId: { ...state.byId, [c.id]: c },
        allIds: [c.id, ...state.allIds],
        error: null,
      }));

      return { ok: true, data: c };
    } catch (e) {
      set({ error: e?.message ?? "Failed to create conversation" });
      return { ok: false, error: e?.message };
    }
  },

  update: async (id, patch = {}) => {
    if (!canEditProject()) return { ok: false, error: "No edit permission" };

    const api = window?.api?.conversations;
    if (!api?.update) return { ok: false, error: "window.api.conversations.update is not available" };

    // Optimistic update
    set((state) => ({
      byId: {
        ...state.byId,
        [id]: state.byId[id] ? { ...state.byId[id], ...patch } : state.byId[id],
      },
    }));

    try {
      const c = await api.update(id, patch);
      if (!c?.id) return { ok: false, error: "Failed to update conversation" };

      set((state) => ({
        byId: { ...state.byId, [c.id]: c },
        error: null,
      }));

      return { ok: true, data: c };
    } catch (e) {
      set({ error: e?.message ?? "Failed to update conversation" });
      return { ok: false, error: e?.message };
    }
  },

  delete: async (id) => {
    if (!canEditProject()) return { ok: false, error: "No edit permission" };

    const api = window?.api?.conversations;
    if (!api?.delete) return { ok: false, error: "window.api.conversations.delete is not available" };

    // Optimistic remove from list
    set((state) => ({
      allIds: state.allIds.filter((x) => x !== id),
    }));

    try {
      await api.delete(id);
      return { ok: true };
    } catch (e) {
      set({ error: e?.message ?? "Failed to delete conversation" });
      return { ok: false, error: e?.message };
    }
  },

  hardDelete: async (id) => {
    if (!canEditProject()) return { ok: false, error: "No edit permission" };

    const api = window?.api?.conversations;
    if (!api?.hardDelete) return { ok: false, error: "window.api.conversations.hardDelete is not available" };

    set((state) => {
      const nextById = { ...state.byId };
      delete nextById[id];
      return { byId: nextById, allIds: state.allIds.filter((x) => x !== id) };
    });

    try {
      await api.hardDelete(id);
      return { ok: true };
    } catch (e) {
      set({ error: e?.message ?? "Failed to hard-delete conversation" });
      return { ok: false, error: e?.message };
    }
  },
}));
