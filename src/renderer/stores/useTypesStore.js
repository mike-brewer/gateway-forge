import { create } from "zustand";
import { canEditProject } from "../utils/permissions";

function isObj(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function cloneTypes(t) {
  // shallow clone root + entity + relation; deeper clones happen only where needed
  return {
    ...t,
    entity: isObj(t?.entity) ? { ...t.entity } : {},
    relation: isObj(t?.relation) ? { ...t.relation } : {},
  };
}

function normGroup(group) {
  const g = String(group || "").trim().toLowerCase();
  if (g !== "entity" && g !== "relation") throw new Error("group must be 'entity' or 'relation'");
  return g;
}

// Track the cleanup function for the remote-update listener
let _unsubRemote = null;

export const useTypesStore = create((set, get) => ({
  types: null,
  isLoading: false,
  error: null,
  projectPath: null,

  clear: () => {
    // Tear down remote update listener
    if (_unsubRemote) { try { _unsubRemote(); } catch {} _unsubRemote = null; }
    set({ types: null, isLoading: false, error: null, projectPath: null });
  },

  /**
   * Subscribe to remote types updates pushed from the main process.
   * Call this once after loading types (e.g. on project open).
   */
  subscribeRemote: async () => {
    const api = window?.api?.types;
    if (!api?.subscribe || !api?.onUpdate) return;

    // Already subscribed? no-op
    if (_unsubRemote) return;

    // Tell main to start pushing updates
    await api.subscribe("types");

    // Listen for pushed updates -> re-fetch fresh types from main
    _unsubRemote = api.onUpdate(async (_payload) => {
      const projectPath = get().projectPath;
      if (!projectPath) return;
      try {
        const types = await api.load(projectPath);
        set({ types });
      } catch (e) {
        console.error("[useTypesStore] remote update re-fetch failed:", e);
      }
    });
  },

  /**
   * Unsubscribe from remote types updates.
   */
  unsubscribeRemote: async () => {
    if (_unsubRemote) { try { _unsubRemote(); } catch {} _unsubRemote = null; }
    const api = window?.api?.types;
    if (api?.unsubscribe) await api.unsubscribe("types");
  },

  loadTypes: async (projectPath) => {
    if (!projectPath) return null;
    set({ isLoading: true, error: null });
    try {
      const types = await window.api.types.load(projectPath);
      set({ types, isLoading: false, projectPath });
      return types;
    } catch (e) {
      set({ error: String(e?.message || e), isLoading: false });
      throw e;
    }
  },

  // deep-merge in main (great for add/edit, not delete)
  updateTypes: async (patch) => {
    if (!canEditProject()) return null;
    set({ error: null });
    try {
      const types = await window.api.types.update(patch, get().projectPath);
      set({ types });
      return types;
    } catch (e) {
      set({ error: String(e?.message || e) });
      throw e;
    }
  },

  // replace whole object (best for deletes)
  saveTypes: async (nextTypes) => {
    if (!canEditProject()) return null;
    set({ error: null });
    try {
      const types = await window.api.types.save(nextTypes, get().projectPath);
      set({ types });
      return types;
    } catch (e) {
      set({ error: String(e?.message || e) });
      throw e;
    }
  },

  resetTypes: async () => {
    set({ error: null });
    try {
      const types = await window.api.types.reset(get().projectPath);
      set({ types });
      return types;
    } catch (e) {
      set({ error: String(e?.message || e) });
      throw e;
    }
  },

  // -----------------------------
  // NEW: removals (entity/relation)
  // -----------------------------

  /**
   * Remove a type under types.entity or types.relation.
   * Example: removeType("entity", "character")
   * Example: removeType("relation", "contains")
   */
  removeType: async (group, typeId) => {
    const cur = get().types;
    if (!cur) return null;

    const g = normGroup(group);
    const id = String(typeId || "").trim();
    if (!id) return cur;

    if (!isObj(cur[g]) || !Object.prototype.hasOwnProperty.call(cur[g], id)) {
      return cur; // nothing to remove
    }

    const next = cloneTypes(cur);
    delete next[g][id];

    return await get().saveTypes(next);
  },

  /**
   * Remove a subtype under types.entity[typeId].subtypes OR types.relation[typeId].subtypes
   * Example: removeSubtype("entity", "character", "protagonist")
   */
  removeSubtype: async (group, typeId, subtypeId) => {
    const cur = get().types;
    if (!cur) return null;

    const g = normGroup(group);
    const t = String(typeId || "").trim();
    const s = String(subtypeId || "").trim();
    if (!t || !s) return cur;

    const typeObj = cur?.[g]?.[t];
    const subs = typeObj?.subtypes;

    if (!isObj(typeObj) || !isObj(subs) || !Object.prototype.hasOwnProperty.call(subs, s)) {
      return cur; // nothing to remove
    }

    const next = cloneTypes(cur);

    // clone the specific type object and its subtypes map
    next[g][t] = { ...typeObj, subtypes: { ...subs } };
    delete next[g][t].subtypes[s];

    return await get().saveTypes(next);
  },

  /**
   * Remove multiple types in one save.
   * Example: removeTypes("entity", ["character","location"])
   */
  removeTypes: async (group, typeIds = []) => {
    const cur = get().types;
    if (!cur) return null;

    const g = normGroup(group);
    if (!Array.isArray(typeIds) || typeIds.length === 0) return cur;

    const next = cloneTypes(cur);
    let changed = false;

    for (const raw of typeIds) {
      const id = String(raw || "").trim();
      if (!id) continue;
      if (Object.prototype.hasOwnProperty.call(next[g], id)) {
        delete next[g][id];
        changed = true;
      }
    }

    if (!changed) return cur;
    return await get().saveTypes(next);
  },

  /**
   * Remove multiple subtypes for a single type in one save.
   * Example: removeSubtypes("entity", "character", ["npc","player"])
   */
  removeSubtypes: async (group, typeId, subtypeIds = []) => {
    const cur = get().types;
    if (!cur) return null;

    const g = normGroup(group);
    const t = String(typeId || "").trim();
    if (!t || !Array.isArray(subtypeIds) || subtypeIds.length === 0) return cur;

    const typeObj = cur?.[g]?.[t];
    const subs = typeObj?.subtypes;
    if (!isObj(typeObj) || !isObj(subs)) return cur;

    const next = cloneTypes(cur);
    next[g][t] = { ...typeObj, subtypes: { ...subs } };

    let changed = false;
    for (const raw of subtypeIds) {
      const s = String(raw || "").trim();
      if (!s) continue;
      if (Object.prototype.hasOwnProperty.call(next[g][t].subtypes, s)) {
        delete next[g][t].subtypes[s];
        changed = true;
      }
    }

    if (!changed) return cur;
    return await get().saveTypes(next);
  },

  /**
   * Optional: remove ALL subtypes for a type (keeps the type)
   * Example: clearSubtypes("entity", "character")
   */
  clearSubtypes: async (group, typeId) => {
    const cur = get().types;
    if (!cur) return null;

    const g = normGroup(group);
    const t = String(typeId || "").trim();
    if (!t) return cur;

    const typeObj = cur?.[g]?.[t];
    if (!isObj(typeObj)) return cur;

    const next = cloneTypes(cur);
    next[g][t] = { ...typeObj, subtypes: {} };

    return await get().saveTypes(next);
  },
}));
