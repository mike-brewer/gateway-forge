import { create } from "zustand";
import { ID } from "../utils/helpers";
import { canEditProject } from "../utils/permissions";


const EMPTY_ARRAY = Object.freeze([]);
const EMPTY_OBJECT = Object.freeze({});


function normalizeList(list) {
  const byId = {};
  const allIds = [];
  const byType = {};

  for (const r of Array.isArray(list) ? list : []) {
    if (!r || !r.id) continue;
    byId[r.id] = r;
    allIds.push(r.id);
    
    // Index by type
    if (r.type) {
      if (!byType[r.type]) byType[r.type] = [];
      byType[r.type].push(r);
    }
  }

  return { byId, allIds, byType };
}


function addToIndex(map, type, keyId, relId) {
  if (!type || !keyId || !relId) return;
  if (!map[type]) map[type] = {};
  if (!map[type][keyId]) map[type][keyId] = [];
  const arr = map[type][keyId];
  if (!arr.includes(relId)) arr.push(relId);
}

function removeFromIndex(map, type, keyId, relId) {
  const arr = map?.[type]?.[keyId];
  if (!arr) return;
  const next = arr.filter((x) => x !== relId);
  if (next.length) map[type][keyId] = next;
  else delete map[type][keyId];
  if (Object.keys(map[type]).length === 0) delete map[type];
}

function buildIndexes(byId, allIds) {
  const byTypeBySource = {};
  const byTypeByTarget = {};
  const byType = {};

  for (const id of allIds) {
    const r = byId[id];
    if (!r) continue;
    if (r.deleted_at != null) continue;

    addToIndex(byTypeBySource, r.type, r.source, id);
    addToIndex(byTypeByTarget, r.type, r.target, id);
    
    // Index by type
    if (r.type) {
      if (!byType[r.type]) byType[r.type] = [];
      byType[r.type].push(r);
    }
  }

  return { byTypeBySource, byTypeByTarget, byType };
}


// TODO: add a simple "bySource" and "byTarget" index for convenience?

export const useRelationsStore = create((set, get) => ({
    // normalized cache
    byId: EMPTY_OBJECT,   // { [id]: relation }
    byType: EMPTY_OBJECT, // { [type]: [relation, relation, ...] }
    allIds: EMPTY_ARRAY, // [id, id, ...]
    byTypeBySource: EMPTY_OBJECT, // [type][sourceId] -> [relationId]
    byTypeByTarget: EMPTY_OBJECT, // [type][targetId] -> [relationId]


    // ui state
    isLoaded: false,
    isLoading: false,
    error: null,

    clear: () => set({ byId: EMPTY_OBJECT, byType: EMPTY_OBJECT, allIds: EMPTY_ARRAY, byTypeBySource: EMPTY_OBJECT, byTypeByTarget: EMPTY_OBJECT, isLoaded: false, isLoading: false, error: null }),

    // helpers (don’t use inside zustand selectors)
    has: (id) => !!get().byId[id],
    getLocal: (id) => get().byId[id] || null,

    // Convenience: get relations for an entity (source or target).
    // Uses byTypeBySource / byTypeByTarget indexes for O(relations_for_entity)
    // lookup instead of iterating the entire relations collection.
    getForEntityLocal: (entityId, opts) => {
        const includeDeleted = !!opts?.includeDeleted;
        const { byId, byTypeBySource, byTypeByTarget } = get();
        const seen = new Set();
        const out = [];

        const addIfValid = (id) => {
            if (seen.has(id)) return;
            seen.add(id);
            const r = byId[id];
            if (!r) return;
            if (!includeDeleted && r.deleted_at != null) return;
            out.push(r);
        };

        // Collect from source index (entity is the source of these relations)
        for (const typeMap of Object.values(byTypeBySource)) {
            const ids = typeMap[entityId];
            if (ids) for (const id of ids) addIfValid(id);
        }

        // Collect from target index (entity is the target of these relations)
        for (const typeMap of Object.values(byTypeByTarget)) {
            const ids = typeMap[entityId];
            if (ids) for (const id of ids) addIfValid(id);
        }

        // newest first (matches backend default)
        out.sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));
        return out;
    },


    
    

    // ---- API ----
    loadAll: async (projectPath, params={}) => {

        if (params?.refresh) {
            set({ byId: {}, allIds: [], byTypeBySource: {}, byTypeByTarget: {}, isLoaded: false, isLoading: false, error: null });
        };


        const api = window?.api?.relations;
        if (!api?.all) {
            set({ isLoaded: true, isLoading: false, error: "window.api.relations.all is not available" });
            return [];
        }

        if (!params?.refresh && get().isLoading) return [];

        set({ isLoading: true, error: null });

        try {
            const list = await api.all(projectPath, params || {});
            const { byId, allIds, byType } = normalizeList(list);
            const { byTypeBySource, byTypeByTarget } = buildIndexes(byId, allIds);
            
            
            set({
                byId,
                byType,
                allIds,
                byTypeBySource,
                byTypeByTarget,
                isLoaded: true,
                isLoading: false,
                error: null,
            });

            return list;
        } catch (e) {
            set({
                isLoaded: true,
                isLoading: false,
                error: e?.message || "Failed to load relations",
            });
            return [];
        }
    },

    fetch: async (id) => {
        if (!id) return null;

        const api = window?.api?.relations;
        if (!api?.get) {
            set({ error: "window.api.relations.get is not available" });
            return null;
        }

        try {
            const rel = await api.get(id);
            if (!rel) return null;

            set((state) => {
                const nextById = { ...state.byId, [id]: rel };
                const nextAllIds = state.allIds.includes(id) ? state.allIds : state.allIds.concat(id);
                const { byTypeBySource, byTypeByTarget, byType } = buildIndexes(nextById, nextAllIds);
                return { byId: nextById, byType, allIds: nextAllIds, byTypeBySource, byTypeByTarget, error: null };
            });


            return rel;
        } catch (e) {
            set({ error: e?.message || "Failed to fetch relation" });
            return null;
        }
    },

    create: async (relation) => {
        if (!canEditProject()) return null;

        const api = window?.api?.relations;
        if (!api?.create) {
            set({ error: "window.api.relations.create is not available" });
            return null;
        }

        if (!relation || typeof relation !== "object") {
            set({ error: "create: relation must be an object" });
            return null;
        }

        // Auto id if missing
        if (!relation.id) relation.id = ID([8, 4, 4, 4, 12]);

        // Basic required fields
        if (!relation.source || !relation.target) {
            set({ error: "create: relation.source and relation.target are required" });
            return null;
        }

        // Default bidirectional
        if (relation.bidirectional === undefined) relation.bidirectional = 0;

        try {
            const created = await api.create(relation);
            if (!created?.id) return null;

            set((state) => {
                const nextById = { ...state.byId, [created.id]: created };
                const nextAllIds = state.allIds.includes(created.id) ? state.allIds : state.allIds.concat(created.id);

                const { byTypeBySource, byTypeByTarget, byType } = buildIndexes(nextById, nextAllIds);

                return { byId: nextById, byType, allIds: nextAllIds, byTypeBySource, byTypeByTarget, error: null };
            });


            return created;
        } catch (e) {
            set({ error: e?.message || "Failed to create relation" });
            return null;
        }
    },

    update: async (id, patch) => {
        if (!canEditProject()) return null;

        if (!id) return null;

        const api = window?.api?.relations;
        if (!api?.update) {
            set({ error: "window.api.relations.update is not available" });
            return null;
        }

        const prev = get().byId[id];

        // optimistic update
        if (prev) {
            const optimistic = {
                ...prev,
                ...(patch?.source != null ? { source: patch.source } : null),
                ...(patch?.target != null ? { target: patch.target } : null),
                ...(patch?.bidirectional !== undefined ? { bidirectional: Number(patch.bidirectional || 0) } : null),
                ...(patch?.type != null ? { type: patch.type } : null),
                ...(patch?.subtype !== undefined ? { subtype: patch.subtype } : null),
                ...(patch?.data != null ? { data: { ...(prev.data || {}), ...(patch.data || {}) } } : null),
                updated_at: Date.now(),
            };

            set((state) => {
                const nextById = { ...state.byId, [id]: optimistic };
                const { byTypeBySource, byTypeByTarget, byType } = buildIndexes(nextById, state.allIds);
                return { byId: nextById, byType, byTypeBySource, byTypeByTarget };
            });
        }

        try {
            const updated = await api.update(id, patch || {});
            if (!updated) return null;

            set((state) => {
                const nextById = { ...state.byId, [id]: updated };
                const { byTypeBySource, byTypeByTarget, byType } = buildIndexes(nextById, state.allIds);
                return {
                    byId: nextById,
                    byType,
                    allIds: state.allIds.includes(id) ? state.allIds : state.allIds.concat(id),
                    byTypeBySource,
                    byTypeByTarget,
                    error: null,
                };
            });


            return updated;
        } catch (e) {
            if (prev) {
                set((state) => ({
                byId: { ...state.byId, [id]: prev },
                error: e?.message || "Failed to update relation",
                }));
            } else {
                set({ error: e?.message || "Failed to update relation" });
            }
            return null;
        }
    },

    delete: async (ids) => {
        if (!canEditProject()) return 0;

        if (!Array.isArray(ids) || ids.length === 0) return 0;

        const api = window?.api?.relations;
        if (!api?.delete) {
            set({ error: "window.api.relations.delete is not available" });
            return 0;
        }

        // optimistic soft-delete
        const prevs = {};
        set((state) => {
            const nextById = { ...state.byId };
            for (const id of ids) {
                const prev = state.byId[id];
                if (prev) {
                    prevs[id] = prev;
                    nextById[id] = { ...prev, deleted_at: Date.now(), updated_at: Date.now() };
                }
            }
            const { byTypeBySource, byTypeByTarget, byType } = buildIndexes(nextById, state.allIds);
            return { byId: nextById, byType, byTypeBySource, byTypeByTarget };
        });

        try {
            const count = await api.delete(ids);

            // if some failed, revert those
            if (count < ids.length) {
                set((state) => {
                    const nextById = { ...state.byId };
                    for (const id of ids) {
                        if (prevs[id]) {
                            nextById[id] = prevs[id];
                        }
                    }
                    const { byTypeBySource, byTypeByTarget, byType } = buildIndexes(nextById, state.allIds);
                    return { byId: nextById, byType, byTypeBySource, byTypeByTarget };
                });
            }

            set({ error: null });
            return count;
        } catch (e) {
            // revert all
            set((state) => {
                const nextById = { ...state.byId };
                for (const id of ids) {
                    if (prevs[id]) {
                        nextById[id] = prevs[id];
                    }
                }
                const { byTypeBySource, byTypeByTarget, byType } = buildIndexes(nextById, state.allIds);
                return { byId: nextById, byType, byTypeBySource, byTypeByTarget };
            });
            set({ error: e?.message || "Failed to delete relations" });
            return 0;
        }
    },


    hardDelete: async (ids) => {
        if (!canEditProject()) return false;

        if (!Array.isArray(ids) || ids.length === 0) return false;

        const api = window?.api?.relations;
        if (!api?.hardDelete) {
            set({ error: "window.api.relations.hardDelete is not available" });
            return false;
        }

        // optimistic hard-delete locally
        const prevs = {};
        set((state) => {
            const nextById = { ...state.byId };
            const nextAllIds = state.allIds.filter((rid) => {
                if (ids.includes(rid)) {
                    prevs[rid] = state.byId[rid];
                    delete nextById[rid];
                    return false;
                }
                return true;
            });
            const { byTypeBySource, byTypeByTarget, byType } = buildIndexes(nextById, nextAllIds);
            return { byId: nextById, byType, allIds: nextAllIds, byTypeBySource, byTypeByTarget };
        });

        try {
            const ok = await api.hardDelete(ids);

            if (!ok) {
                // revert
                set((state) => {
                    const nextById = { ...state.byId };
                    const nextAllIds = [...state.allIds];
                    for (const id of ids) {
                        if (prevs[id]) {
                            nextById[id] = prevs[id];
                            if (!nextAllIds.includes(id)) nextAllIds.push(id);
                        }
                    }
                    const { byTypeBySource, byTypeByTarget, byType } = buildIndexes(nextById, nextAllIds);
                    return { byId: nextById, byType, allIds: nextAllIds, byTypeBySource, byTypeByTarget };
                });
            }

            set({ error: null });
            return !!ok;
        } catch (e) {
            // revert
            set((state) => {
                const nextById = { ...state.byId };
                const nextAllIds = [...state.allIds];
                for (const id of ids) {
                    if (prevs[id]) {
                        nextById[id] = prevs[id];
                        if (!nextAllIds.includes(id)) nextAllIds.push(id);
                    }
                }
                const { byTypeBySource, byTypeByTarget, byType } = buildIndexes(nextById, nextAllIds);
                return { byId: nextById, byType, allIds: nextAllIds, byTypeBySource, byTypeByTarget };
            });
            set({ error: e?.message || "Failed to hard delete relations" });
            return false;
        }
    },





    isTargetInType: (type, entityId) => {
        const idx = get().byTypeByTarget?.[type]?.[entityId];
        return Array.isArray(idx) && idx.length > 0;
    },

    getParentsByType: (type, targetId) => {
        const ids = get().byTypeByTarget?.[type]?.[targetId] || [];
        return ids
            .map((rid) => get().byId[rid])
            .filter(Boolean)
            .map((r) => r.source);
    },

    
    upsertMany: (rels) => {
        const list = Array.isArray(rels) ? rels : [];
        if (!list.length) return;

        set((state) => {
            const nextById = { ...state.byId };
            const nextAllIds = state.allIds.slice();

            for (const r of list) {
            if (!r?.id) continue;
            nextById[r.id] = r;
            if (!nextAllIds.includes(r.id)) nextAllIds.push(r.id);
            }

            const { byTypeBySource, byTypeByTarget, byType } = buildIndexes(nextById, nextAllIds);

            return {
            byId: nextById,
            byType,
            allIds: nextAllIds,
            byTypeBySource,
            byTypeByTarget,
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
            const { byTypeBySource, byTypeByTarget, byType } = buildIndexes(nextById, nextAllIds);

            return {
                byId: nextById,
                byType,
                allIds: nextAllIds,
                byTypeBySource,
                byTypeByTarget,
            };
        });
    },

}));
