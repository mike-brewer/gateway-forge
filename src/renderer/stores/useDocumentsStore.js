import { create } from "zustand";
import { ID } from "../utils/helpers";
import { canEditProject } from "../utils/permissions";



const EMPTY_ARRAY = Object.freeze([]);
const EMPTY_OBJECT = Object.freeze({});



function normalizeList(list) {
  const byId = {};
  const allIds = [];

  for (const d of Array.isArray(list) ? list : []) {
    if (!d || !d.id) continue;
    byId[d.id] = d;
    allIds.push(d.id);
  }

  return { byId, allIds };
};





function rebuildIndexes(byId, allIds) {
  const trashIds = [];
  const bySource = {}; // parent_id -> [docId]

  for (const id of Array.isArray(allIds) ? allIds : []) {
    const d = byId[id];
    if (!d) continue;

    if (d.deleted_at != null) trashIds.push(id);

    const pid = d.parent_id;
    if (pid) {
      (bySource[pid] || (bySource[pid] = [])).push(id);
    }
  }

  return { trashIds, bySource };
};





export const useDocumentsStore = create((set, get) => ({
  // normalized cache
  byId: EMPTY_OBJECT,       // { [id]: document }
  allIds: EMPTY_ARRAY,     // [id, id, ...]
  trashIds: EMPTY_ARRAY,   // [id, id, ...]
  bySource: EMPTY_OBJECT,   // { [parent_id]: [docId, docId, ...] }

  // ui state
  isLoaded: false,
  isLoading: false,
  error: null,

  clear: () => set({ byId: EMPTY_OBJECT, allIds: EMPTY_ARRAY, trashIds: EMPTY_ARRAY, bySource: EMPTY_OBJECT, isLoaded: false, isLoading: false, error: null }),

  // ---- helpers (DO NOT use these inside zustand selectors) ----
  has: (id) => !!get().byId[id],
  getLocal: (id) => get().byId[id] || null,
  getIdsBySource: (parentId) => get().bySource[parentId] || [],

  // ---- API ----
  loadAll: async (projectPath, params) => {

    if (params?.refresh) {
      set({ byId: {}, allIds: [], trashIds: [], bySource: {}, isLoaded: false, isLoading: false, error: null });
    };

    const api = window?.api?.documents;
    if (!api?.all) {
      set({ isLoaded: true, isLoading: false, error: "window.api.documents.all is not available" });
      return [];
    }

    if (!params?.refresh && get().isLoading) return [];

    set({ isLoading: true, error: null });

    try {
      const list = await api.all(projectPath, params || {});
      const { byId, allIds } = normalizeList(list);
      const { trashIds, bySource } = rebuildIndexes(byId, allIds);

      set({
        byId,
        allIds,
        trashIds,
        bySource,
        isLoaded: true,
        isLoading: false,
        error: null,
      });

      return list;
    } catch (e) {
      set({
        isLoaded: true,
        isLoading: false,
        error: e?.message || "Failed to load documents",
      });
      return [];
    }
  },

  // Fetch one document from backend if missing/stale
  fetch: async (id) => {
    if (!id) return null;

    const api = window?.api?.documents;
    if (!api?.get) {
      set({ error: "window.api.documents.get is not available" });
      return null;
    }

    try {
      const doc = await api.get(id);
      if (!doc) return null;

      set((state) => {
        const nextById = { ...state.byId, [id]: doc };
        const nextAllIds = state.allIds.includes(id) ? state.allIds : state.allIds.concat(id);
        const { trashIds, bySource } = rebuildIndexes(nextById, nextAllIds);
        return { byId: nextById, allIds: nextAllIds, trashIds, bySource, error: null };
      });

      return doc;
    } catch (e) {
      set({ error: e?.message || "Failed to fetch document" });
      return null;
    }
  },

  // Create document (backend returns created doc)
  create: async (doc) => {
    if (!canEditProject()) return null;

    if (!doc) doc = {};
    if (!doc.id) doc.id = ID([8, 4, 4, 4, 12]);

    const api = window?.api?.documents;
    if (!api?.create) {
      set({ error: "window.api.documents.create is not available" });
      return null;
    }

    try {
      const created = await api.create(doc);
      if (!created?.id) return null;

      set((state) => {
        const nextById = { ...state.byId, [created.id]: created };
        const nextAllIds = state.allIds.includes(created.id) ? state.allIds : state.allIds.concat(created.id);
        const { trashIds, bySource } = rebuildIndexes(nextById, nextAllIds);
        return { byId: nextById, allIds: nextAllIds, trashIds, bySource, error: null };
      });

      return created;
    } catch (e) {
      set({ error: e?.message || "Failed to create document" });
      return null;
    }
  },

  // Update document (backend returns updated doc)
  update: async (id, patch) => {
    if (!canEditProject()) return null;

    if (!id) return null;

    const api = window?.api?.documents;
    if (!api?.update) {
      set({ error: "window.api.documents.update is not available" });
      return null;
    }

    // optimistic update
    const prev = get().byId[id];
    if (prev) {
      const optimistic = {
        ...prev,
        ...(patch?.title != null ? { title: patch.title } : null),
        ...(patch?.parent_id != null ? { parent_id: patch.parent_id } : null),
        ...(patch?.parent_type != null ? { parent_type: patch.parent_type } : null),
        ...(patch?.format != null ? { format: patch.format } : null),
        ...(patch?.markdown != null ? { markdown: patch.markdown } : null),
        ...(patch?.editor_type != null ? { editor_type: patch.editor_type } : null),
        ...(patch?.sections !== undefined ? { sections: patch.sections } : null),
        ...(patch?.data !== undefined ? { data: patch.data } : null),
        ...(patch?.deleted_at !== undefined ? { deleted_at: patch.deleted_at } : null),
        updated_at: Date.now(),
      };

      set((state) => {
        const nextById = { ...state.byId, [id]: optimistic };
        const { trashIds, bySource } = rebuildIndexes(nextById, state.allIds);
        return { byId: nextById, trashIds, bySource };
      });
    }

    try {
      const updated = await api.update(id, patch || {});
      if (!updated) return null;

      set((state) => {
        const nextById = { ...state.byId, [id]: updated };
        const nextAllIds = state.allIds.includes(id) ? state.allIds : state.allIds.concat(id);
        const { trashIds, bySource } = rebuildIndexes(nextById, nextAllIds);
        return { byId: nextById, allIds: nextAllIds, trashIds, bySource, error: null };
      });

      return updated;
    } catch (e) {
      // revert optimistic
      if (prev) {
        set((state) => {
          const nextById = { ...state.byId, [id]: prev };
          const { trashIds, bySource } = rebuildIndexes(nextById, state.allIds);
          return { byId: nextById, trashIds, bySource, error: e?.message || "Failed to update document" };
        });
      } else {
        set({ error: e?.message || "Failed to update document" });
      }
      return null;
    }
  },

  restore: async (ids) => {
    if (!canEditProject()) return false;

    if (!Array.isArray(ids) || ids.length === 0) return false;

    const api = window?.api?.documents;
    if (!api?.restore) {
      set({ error: "window.api.documents.restore is not available" });
      return false;
    }

    const prevs = {};
    ids.forEach((id) => {
      const d = get().byId[id];
      if (d) prevs[id] = d;
    });

    if (Object.keys(prevs).length > 0) {
      set((state) => {
        const nextById = { ...state.byId };
        Object.entries(prevs).forEach(([id, d]) => {
          nextById[id] = { ...d, deleted_at: null, updated_at: Date.now() };
        });
        const { trashIds, bySource } = rebuildIndexes(nextById, state.allIds);
        return { byId: nextById, trashIds, bySource };
      });
    }

    try {
      // single batched restore call to backend
      const restoredCount = await api.restore(ids);

      if (!restoredCount) {
        set((state) => {
          const nextById = { ...state.byId };
          Object.entries(prevs).forEach(([id, d]) => {
            nextById[id] = d;
          });
          const { trashIds, bySource } = rebuildIndexes(nextById, state.allIds);
          return { byId: nextById, trashIds, bySource };
        });
      }

      set({ error: null });
      return !!restoredCount;
    } catch (e) {
      set((state) => {
        const nextById = { ...state.byId };
        Object.entries(prevs).forEach(([id, d]) => {
          nextById[id] = d;
        });
        const { trashIds, bySource } = rebuildIndexes(nextById, state.allIds);
        return { byId: nextById, trashIds, bySource, error: e?.message || "Failed to restore documents" };
      });
      return false;
    }
  },

  delete: async (ids) => {
    if (!canEditProject()) return false;

    if (!Array.isArray(ids) || ids.length === 0) return false;

    const api = window?.api?.documents;
    if (!api?.delete) {
      set({ error: "window.api.documents.delete is not available" });
      return false;
    }

    const prevs = {};
    ids.forEach((id) => {
      const d = get().byId[id];
      if (d) prevs[id] = d;
    });

    const now = Date.now();

    if (Object.keys(prevs).length > 0) {
      set((state) => {
        const nextById = { ...state.byId };
        Object.entries(prevs).forEach(([id, d]) => {
          nextById[id] = { ...d, deleted_at: now, updated_at: now };
        });
        const { trashIds, bySource } = rebuildIndexes(nextById, state.allIds);
        return { byId: nextById, trashIds, bySource };
      });
    }

    try {
      const ok = await api.delete(ids);

      if (!ok) {
        set((state) => {
          const nextById = { ...state.byId };
          Object.entries(prevs).forEach(([id, d]) => {
            nextById[id] = d;
          });
          const { trashIds, bySource } = rebuildIndexes(nextById, state.allIds);
          return { byId: nextById, trashIds, bySource };
        });
      }

      set({ error: null });
      return !!ok;
    } catch (e) {
      set((state) => {
        const nextById = { ...state.byId };
        Object.entries(prevs).forEach(([id, d]) => {
          nextById[id] = d;
        });
        const { trashIds, bySource } = rebuildIndexes(nextById, state.allIds);
        return { byId: nextById, trashIds, bySource, error: e?.message || "Failed to delete documents" };
      });
      return false;
    }
  },

  hardDelete: async (ids) => {
    if (!canEditProject()) return false;

    if (!Array.isArray(ids) || ids.length === 0) return false;

    const api = window?.api?.documents;
    if (!api?.hardDelete) {
      set({ error: "window.api.documents.hardDelete is not available" });
      return false;
    }

    const prevs = {};
    ids.forEach((id) => {
      const d = get().byId[id];
      if (d) prevs[id] = d;
    });

    const removedIds = Object.keys(prevs);

    if (removedIds.length > 0) {
      set((state) => {
        const nextById = { ...state.byId };
        removedIds.forEach((id) => delete nextById[id]);
        const nextAllIds = state.allIds.filter((did) => !removedIds.includes(did));
        const { trashIds, bySource } = rebuildIndexes(nextById, nextAllIds);
        return { byId: nextById, allIds: nextAllIds, trashIds, bySource };
      });
    }

    try {
      const ok = await api.hardDelete(ids);

      if (!ok) {
        // revert
        set((state) => {
          const nextById = { ...state.byId };
          Object.entries(prevs).forEach(([id, d]) => {
            nextById[id] = d;
          });
          const nextAllIds = state.allIds.concat(removedIds.filter((id) => !state.allIds.includes(id)));
          const { trashIds, bySource } = rebuildIndexes(nextById, nextAllIds);
          return { byId: nextById, allIds: nextAllIds, trashIds, bySource };
        });
      }

      set({ error: null });
      return !!ok;
    } catch (e) {
      // revert
      set((state) => {
        const nextById = { ...state.byId };
        Object.entries(prevs).forEach(([id, d]) => {
          nextById[id] = d;
        });
        const nextAllIds = state.allIds.concat(removedIds.filter((id) => !state.allIds.includes(id)));
        const { trashIds, bySource } = rebuildIndexes(nextById, nextAllIds);
        return { byId: nextById, allIds: nextAllIds, trashIds, bySource, error: e?.message || "Failed to hard delete documents" };
      });
      return false;
    }
  },

  // Clear local cache (call on project switch)
  upsertMany: (docs) => {
    const list = Array.isArray(docs) ? docs : [];
    if (!list.length) return;

    set((state) => {
      const nextById = { ...state.byId };
      const nextAllIds = state.allIds.slice();

      for (const d of list) {
        if (!d?.id) continue;
        nextById[d.id] = d;
        if (!nextAllIds.includes(d.id)) nextAllIds.push(d.id);
      }

      const { trashIds, bySource } = rebuildIndexes(nextById, nextAllIds);

      return {
        byId: nextById,
        allIds: nextAllIds,
        trashIds,
        bySource,
      };
    });
  },

  removeMany: (ids) => {
    const list = Array.isArray(ids) ? ids : [];
    if (!list.length) return;

    set((state) => {
      const nextById = { ...state.byId };
      for (const id of list) delete nextById[id];

      const nextAllIds = state.allIds.filter((id) => !list.includes(id));
      const { trashIds, bySource } = rebuildIndexes(nextById, nextAllIds);

      return {
        byId: nextById,
        allIds: nextAllIds,
        trashIds,
        bySource,
      };
    });
  },

}));
