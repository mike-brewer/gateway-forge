import { create } from "zustand";
import { ID } from "../utils/helpers";
import { useNotificationStore } from "./useNotificationStore";
import { canEditProject } from "../utils/permissions";

const _entTag = '[EntitiesStore]';



const EMPTY_ARRAY = Object.freeze([]);
const EMPTY_OBJECT = Object.freeze({});



function normalizeList(list) {
  const byId = {};
  const allIds = [];
  const byType = {};

  for (const e of Array.isArray(list) ? list : []) {
    if (!e || !e.id) continue;
    byId[e.id] = e;
    allIds.push(e.id);
    
    // Index by type
    if (e.type) {
      if (!byType[e.type]) byType[e.type] = [];
      byType[e.type].push(e);
    }
  }

  return { byId, allIds, byType };
}

export const useEntitiesStore = create((set, get) => ({
  // normalized cache
  byId: EMPTY_OBJECT,       // { [id]: entity }
  byType: EMPTY_OBJECT,     // { [type]: [entity, entity, ...] }
  allIds: EMPTY_ARRAY,     // [id, id, ...]
  trashIds: EMPTY_ARRAY,   // [id, id, ...] // optional, for quick access to deleted entities

  // ui state
  isLoaded: false,
  isLoading: false,
  error: null,

  clear: () => set({ byId: EMPTY_OBJECT, byType: EMPTY_OBJECT, allIds: EMPTY_ARRAY, trashIds: EMPTY_ARRAY, isLoaded: false, isLoading: false, error: null }),

  // ---- selectors/helpers (DO NOT use these inside zustand selectors) ----
  // Use store selectors from components instead, e.g. useEntitiesStore(s=>s.byId[id])
  has: (id) => !!get().byId[id],
  getLocal: (id) => get().byId[id] || null,

  // ---- API ----
  loadAll: async (projectPath, params={}) => {
    console.log(_entTag, 'loadAll() called', { projectPath, params, currentIsLoaded: get().isLoaded, currentIsLoading: get().isLoading });

    if (params?.refresh) {
      console.log(_entTag, 'loadAll() refresh — resetting state');
      set({ byId: {}, byType: {}, allIds: [], isLoaded: false, isLoading: false, error: null });
    };


    const api = window?.api?.entities;
    if (!api?.all) {
      console.error(_entTag, 'loadAll() FAILED — window.api.entities.all is not available');
      set({ isLoaded: true, isLoading: false, error: "window.api.entities.all is not available" });
      return [];
    }

    if (!params?.refresh && get().isLoading) {
      console.log(_entTag, 'loadAll() skipped — already loading');
      return [];
    }

    set({ isLoading: true, error: null });

    try {
      const list = await api.all(projectPath, params || {});
      const { byId, allIds, byType } = normalizeList(list);

      set({
        byId,
        byType,
        allIds,
        isLoaded: true,
        isLoading: false,
        error: null,
      });

      return list;
    } catch (e) {
      set({
        isLoaded: true,
        isLoading: false,
        error: e?.message || "Failed to load entities",
      });
      return [];
    }
  },

  // Fetch one entity from backend if missing/stale
  fetch: async (id) => {
    if (!id) return null;

    const api = window?.api?.entities;
    if (!api?.get) {
      set({ error: "window.api.entities.get is not available" });
      return null;
    }

    try {
      const ent = await api.get(id);
      if (!ent) return null;

      set((state) => {
        const prev = state.byId[id];
        const byType = { ...state.byType };
        
        // Remove from old type if type changed
        if (prev?.type && prev.type !== ent.type) {
          byType[prev.type] = (byType[prev.type] || []).filter(e => e.id !== id);
          if (byType[prev.type].length === 0) delete byType[prev.type];
        }
        
        // Add/update in new type
        if (ent.type) {
          const arr = byType[ent.type] || [];
          const idx = arr.findIndex(e => e.id === id);
          if (idx >= 0) {
            byType[ent.type] = arr.map((e, i) => i === idx ? ent : e);
          } else {
            byType[ent.type] = [...arr, ent];
          }
        }
        
        return {
          byId: { ...state.byId, [id]: ent },
          byType,
          allIds: state.allIds.includes(id) ? state.allIds : state.allIds.concat(id),
          error: null,
        };
      });

      return ent;
    } catch (e) {
      set({ error: e?.message || "Failed to fetch entity" });
      return null;
    }
  },

  // Create entity (backend returns created entity)
  create: async (entity) => {
    console.log(_entTag, 'create() called', { id: entity?.id, type: entity?.type, name: entity?.name });
    if (!canEditProject()) {
      console.warn(_entTag, 'create() BLOCKED by canEditProject()');
      return null;
    }

    if (!entity?.id) {
      entity = { ...entity, id: ID([8,4,4,4,12]) };
    };

    const api = window?.api?.entities;
    if (!api?.create) {
      console.error(_entTag, 'create() FAILED — window.api.entities.create is not available');
      set({ error: "window.api.entities.create is not available" });
      return null;
    }

    try {
      const created = await api.create(entity);
      console.log(_entTag, 'create() IPC result', { created: !!created, hasId: !!created?.id, isGuardObj: created?.ok === false });
      if (created?.ok === false) {
        console.error(_entTag, 'create() — IPC permission guard object returned:', created);
        set({ error: created.error || 'Edit blocked by permission guard' });
        return null;
      }
      if (!created?.id) {
        console.error(_entTag, 'create() — no id in response, entity not created');
        return null;
      }

      set((state) => {
        const byType = { ...state.byType };
        
        // Add to type index
        if (created.type) {
          byType[created.type] = [...(byType[created.type] || []), created];
        }
        
        return {
          byId: { ...state.byId, [created.id]: created },
          byType,
          allIds: state.allIds.includes(created.id) ? state.allIds : state.allIds.concat(created.id),
          error: null,
        };
      });

      return created;
    } catch (e) {
      set({ error: e?.message || "Failed to create entity" });
      return null;
    }
  },

  // Update entity (backend returns updated entity)
  update: async (id, patch) => {
    console.log(_entTag, 'update() called', { id, patchKeys: patch ? Object.keys(patch) : null });
    if (!canEditProject()) {
      console.warn(_entTag, 'update() BLOCKED by canEditProject()');
      return null;
    }

    if (!id) return null;

    const api = window?.api?.entities;
    if (!api?.update) {
      console.error(_entTag, 'update() FAILED — window.api.entities.update is not available');
      set({ error: "window.api.entities.update is not available" });
      return null;
    }

    // optimistic update (optional)
    const prev = get().byId[id];
    if (prev) {
      const optimistic = {
        ...prev,
        ...(patch?.name != null ? { name: patch.name } : null),
        ...(patch?.type != null ? { type: patch.type } : null),
        ...(patch?.subtype !== undefined ? { subtype: patch.subtype } : null),
        ...(patch?.data != null ? { data: { ...(prev.data || {}), ...(patch.data || {}) } } : null),
        updated_at: Date.now(),
      };

      set((state) => {
        const byType = { ...state.byType };
        
        // Handle type change in optimistic update
        if (patch?.type != null && prev.type !== optimistic.type) {
          // Remove from old type
          if (prev.type) {
            byType[prev.type] = (byType[prev.type] || []).filter(e => e.id !== id);
            if (byType[prev.type].length === 0) delete byType[prev.type];
          }
          // Add to new type
          if (optimistic.type) {
            byType[optimistic.type] = [...(byType[optimistic.type] || []), optimistic];
          }
        } else if (optimistic.type) {
          // Update in place
          const arr = byType[optimistic.type] || [];
          const idx = arr.findIndex(e => e.id === id);
          if (idx >= 0) {
            byType[optimistic.type] = arr.map((e, i) => i === idx ? optimistic : e);
          } else {
            byType[optimistic.type] = [...arr, optimistic];
          }
        }
        
        return {
          byId: { ...state.byId, [id]: optimistic },
          byType,
        };
      });
    }

    try {
      const updated = await api.update(id, patch || {});
      console.log(_entTag, 'update() IPC result', { updated: !!updated, hasId: !!updated?.id, isGuardObj: updated?.ok === false });
      if (updated?.ok === false) {
        console.error(_entTag, 'update() — IPC permission guard returned:', updated);
        // Revert optimistic update
        if (prev) {
          set((state) => ({
            byId: { ...state.byId, [id]: prev },
            error: updated.error || 'Edit blocked by permission guard',
          }));
        }
        return null;
      }
      if (!updated) {
        console.warn(_entTag, 'update() — null/undefined result from IPC');
        return null;
      }

      set((state) => {
        const byType = { ...state.byType };
        const oldEnt = state.byId[id];
        
        // Remove from old type if type changed
        if (oldEnt?.type && oldEnt.type !== updated.type) {
          byType[oldEnt.type] = (byType[oldEnt.type] || []).filter(e => e.id !== id);
          if (byType[oldEnt.type].length === 0) delete byType[oldEnt.type];
        }
        
        // Add/update in new type
        if (updated.type) {
          const arr = byType[updated.type] || [];
          const idx = arr.findIndex(e => e.id === id);
          if (idx >= 0) {
            byType[updated.type] = arr.map((e, i) => i === idx ? updated : e);
          } else {
            byType[updated.type] = [...arr, updated];
          }
        }
        
        return {
          byId: { ...state.byId, [id]: updated },
          byType,
          allIds: state.allIds.includes(id) ? state.allIds : state.allIds.concat(id),
          error: null,
        };
      });

      return updated;
    } catch (e) {
      // revert optimistic if we had previous
      if (prev) {
        set((state) => {
          const byType = { ...state.byType };
          const current = state.byId[id];
          
          // Revert type changes
          if (current?.type && current.type !== prev.type) {
            byType[current.type] = (byType[current.type] || []).filter(e => e.id !== id);
            if (byType[current.type].length === 0) delete byType[current.type];
          }
          
          if (prev.type) {
            const arr = byType[prev.type] || [];
            const idx = arr.findIndex(e => e.id === id);
            if (idx >= 0) {
              byType[prev.type] = arr.map((e, i) => i === idx ? prev : e);
            } else {
              byType[prev.type] = [...arr, prev];
            }
          }
          
          return {
            byId: { ...state.byId, [id]: prev },
            byType,
            error: e?.message || "Failed to update entity",
          };
        });
      } else {
        set({ error: e?.message || "Failed to update entity" });
      }
      return null;
    }
  },


  restore: async (ids) => {
    if (!canEditProject()) return false;

    if (!Array.isArray(ids) || ids.length === 0) return false;

    const api = window?.api?.entities;
    if (!api?.restore) {
      set({ error: "window.api.entities.restore is not available" });
      return false;
    }

    // optimistic restore locally
    const prevs = {};
    ids.forEach((id) => {
      const ent = get().byId[id];
      if (ent) {
        prevs[id] = ent;
      }
    });

    if (Object.keys(prevs).length > 0) {
      set((state) => {
        const newById = { ...state.byId };
        const byType = { ...state.byType };
        
        Object.entries(prevs).forEach(([id, ent]) => {
          const restored = { ...ent, deleted_at: null, updated_at: Date.now() };
          newById[id] = restored;
          
          // Update in byType
          if (restored.type) {
            const arr = byType[restored.type] || [];
            const idx = arr.findIndex(e => e.id === id);
            if (idx >= 0) {
              byType[restored.type] = arr.map((e, i) => i === idx ? restored : e);
            } else {
              byType[restored.type] = [...arr, restored];
            }
          }
        });
        
        return { byId: newById, byType };
      });
    }

    try {
      // single batched restore call to backend
      const restoredCount = await api.restore(ids);

      if (restoredCount > 0) {
        const notify = useNotificationStore.getState().notify;
        notify({ type: 'success', message: `Restored ${restoredCount} entit${restoredCount === 1 ? 'y' : 'ies'}` });
      }

      if (!restoredCount) {
        // revert
        set((state) => {
          const newById = { ...state.byId };
          const byType = { ...state.byType };
          
          Object.entries(prevs).forEach(([id, ent]) => {
            newById[id] = ent;
            
            // Revert in byType
            if (ent.type) {
              const arr = byType[ent.type] || [];
              const idx = arr.findIndex(e => e.id === id);
              if (idx >= 0) {
                byType[ent.type] = arr.map((e, i) => i === idx ? ent : e);
              } else {
                byType[ent.type] = [...arr, ent];
              }
            }
          });
          
          return { byId: newById, byType };
        });
      }

      set({ error: null });
      return !!restoredCount;
    } catch (e) {
      // revert
      set((state) => {
        const newById = { ...state.byId };
        const byType = { ...state.byType };
        
        Object.entries(prevs).forEach(([id, ent]) => {
          newById[id] = ent;
          
          // Revert in byType
          if (ent.type) {
            const arr = byType[ent.type] || [];
            const idx = arr.findIndex(e => e.id === id);
            if (idx >= 0) {
              byType[ent.type] = arr.map((e, i) => i === idx ? ent : e);
            } else {
              byType[ent.type] = [...arr, ent];
            }
          }
        });
        
        return { byId: newById, byType };
      });
      set({ error: e?.message || "Failed to restore entities" });
      const notify = useNotificationStore.getState().notify;
      notify({ type: 'error', message: 'Failed to restore entities' });
      return false;
    }
  },

  


  delete: async (ids) => {
    if (!canEditProject()) return false;

    if (!Array.isArray(ids) || ids.length === 0) return false;

    const api = window?.api?.entities;
    if (!api?.delete) {
      set({ error: "window.api.entities.delete is not available" });
      return false;
    }

    // optimistic soft-delete locally
    const prevs = {};
    ids.forEach((id) => {
      const ent = get().byId[id];
      if (ent) {
        prevs[id] = ent;
      }
    });

    if (Object.keys(prevs).length > 0) {
      set((state) => {
        const newById = { ...state.byId };
        const byType = { ...state.byType };
        
        Object.entries(prevs).forEach(([id, ent]) => {
          const deleted = { ...ent, deleted_at: Date.now(), updated_at: Date.now() };
          newById[id] = deleted;
          
          // Update in byType
          if (deleted.type) {
            const arr = byType[deleted.type] || [];
            const idx = arr.findIndex(e => e.id === id);
            if (idx >= 0) {
              byType[deleted.type] = arr.map((e, i) => i === idx ? deleted : e);
            } else {
              byType[deleted.type] = [...arr, deleted];
            }
          }
        });
        
        return { byId: newById, byType };
      });
    }

    try {
      const ok = await api.delete(ids);

      if (!ok) {
        // revert
        set((state) => {
          const newById = { ...state.byId };
          const byType = { ...state.byType };
          
          Object.entries(prevs).forEach(([id, ent]) => {
            newById[id] = ent;
            
            // Revert in byType
            if (ent.type) {
              const arr = byType[ent.type] || [];
              const idx = arr.findIndex(e => e.id === id);
              if (idx >= 0) {
                byType[ent.type] = arr.map((e, i) => i === idx ? ent : e);
              } else {
                byType[ent.type] = [...arr, ent];
              }
            }
          });
          
          return { byId: newById, byType };
        });
      }

      set({ error: null });
      return !!ok;
    } catch (e) {
      // revert
      set((state) => {
        const newById = { ...state.byId };
        const byType = { ...state.byType };
        
        Object.entries(prevs).forEach(([id, ent]) => {
          newById[id] = ent;
          
          // Revert in byType
          if (ent.type) {
            const arr = byType[ent.type] || [];
            const idx = arr.findIndex(e => e.id === id);
            if (idx >= 0) {
              byType[ent.type] = arr.map((e, i) => i === idx ? ent : e);
            } else {
              byType[ent.type] = [...arr, ent];
            }
          }
        });
        
        return { byId: newById, byType };
      });
      set({ error: e?.message || "Failed to delete entities" });
      return false;
    }
  },


  hardDelete: async (ids) => {
    if (!canEditProject()) return false;

    if (!Array.isArray(ids) || ids.length === 0) return false;

    const api = window?.api?.entities;
    if (!api?.hardDelete) {
      set({ error: "window.api.entities.hardDelete is not available" });
      return false;
    }

    // Hard-delete all relations associated with these entities from the
    // renderer's relations store (the backend cascade does the same on disk)
    try {
      const { useRelationsStore } = await import("./useRelationsStore");
      const relState = useRelationsStore.getState();
      const idSet = new Set(ids);
      const relIdsToRemove = relState.allIds.filter((rid) => {
        const r = relState.byId[rid];
        return r && (idSet.has(r.source) || idSet.has(r.target));
      });
      if (relIdsToRemove.length > 0) {
        await relState.hardDelete(relIdsToRemove);
      }
    } catch (e) {
      console.error("Failed to cascade-hard-delete relations in renderer:", e);
    }

    // optimistic hard-delete locally
    const prevs = {};
    ids.forEach((id) => {
      const ent = get().byId[id];
      if (ent) {
        prevs[id] = ent;
      }
    });

    if (Object.keys(prevs).length > 0) {
      set((state) => {
        const newById = { ...state.byId };
        const byType = { ...state.byType };
        
        Object.entries(prevs).forEach(([id, ent]) => {
          delete newById[id];
          
          // Remove from byType
          if (ent.type && byType[ent.type]) {
            byType[ent.type] = byType[ent.type].filter(e => e.id !== id);
            if (byType[ent.type].length === 0) delete byType[ent.type];
          }
        });
        
        return {
          byId: newById,
          byType,
          allIds: state.allIds.filter((eid) => !prevs[eid]),
        };
      });
    }

    try {
      const ok = await api.hardDelete(ids);

      if (!ok) {
        // revert
        set((state) => {
          const newById = { ...state.byId };
          const byType = { ...state.byType };
          
          Object.entries(prevs).forEach(([id, ent]) => {
            newById[id] = ent;
            
            // Restore in byType
            if (ent.type) {
              byType[ent.type] = [...(byType[ent.type] || []), ent];
            }
          });
          
          return {
            byId: newById,
            byType,
            allIds: state.allIds.concat(Object.keys(prevs).filter((id) => !state.allIds.includes(id))),
          };
        });
      }

      set({ error: null });
      return !!ok;
    } catch (e) {
      // revert
      set((state) => {
        const newById = { ...state.byId };
        const byType = { ...state.byType };
        
        Object.entries(prevs).forEach(([id, ent]) => {
          newById[id] = ent;
          
          // Restore in byType
          if (ent.type) {
            byType[ent.type] = [...(byType[ent.type] || []), ent];
          }
        });
        
        return {
          byId: newById,
          byType,
          allIds: state.allIds.concat(Object.keys(prevs).filter((id) => !state.allIds.includes(id))),
        };
      });
      set({ error: e?.message || "Failed to hard delete entities" });
      return false;
    }
  },

  upsertMany: (entities) => {
    const list = Array.isArray(entities) ? entities : [];
    if (!list.length) return;

    set((state) => {
      const byId = { ...state.byId };
      const byType = { ...state.byType };
      const allIds = state.allIds.slice();
      // M-4 fix: use a Set for O(1) membership checks instead of allIds.includes()
      // which is O(n) inside a loop, creating O(n²) behaviour on large CRDT merges.
      const allIdsSet = new Set(allIds);

      for (const e of list) {
        if (!e?.id) continue;
        
        const prev = byId[e.id];
        byId[e.id] = e;
        if (!allIdsSet.has(e.id)) {
          allIds.push(e.id);
          allIdsSet.add(e.id);
        }
        
        // Remove from old type if type changed
        if (prev?.type && prev.type !== e.type) {
          byType[prev.type] = (byType[prev.type] || []).filter(item => item.id !== e.id);
          if (byType[prev.type].length === 0) delete byType[prev.type];
        }
        
        // Add/update in new type
        if (e.type) {
          const arr = byType[e.type] || [];
          const idx = arr.findIndex(item => item.id === e.id);
          if (idx >= 0) {
            byType[e.type] = arr.map((item, i) => i === idx ? e : item);
          } else {
            byType[e.type] = [...arr, e];
          }
        }
      }

      // optional: keep trashIds maintained
      const trashIds = allIds.filter((id) => byId[id]?.deleted_at != null);

      return { byId, byType, allIds, trashIds };
    });
  },

  removeMany: (ids) => {
    const list = Array.isArray(ids) ? ids : [];
    if (!list.length) return;

    set((state) => {
      const byId = { ...state.byId };
      const byType = { ...state.byType };
      
      for (const id of list) {
        const ent = byId[id];
        
        // Remove from byType
        if (ent?.type && byType[ent.type]) {
          byType[ent.type] = byType[ent.type].filter(e => e.id !== id);
          if (byType[ent.type].length === 0) delete byType[ent.type];
        }
        
        delete byId[id];
      }

      const allIds = state.allIds.filter((id) => !list.includes(id));
      const trashIds = allIds.filter((id) => byId[id]?.deleted_at != null);

      return { byId, byType, allIds, trashIds };
    });
  },


}));
