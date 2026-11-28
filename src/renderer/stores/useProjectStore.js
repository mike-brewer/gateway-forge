import { create } from "zustand";

export const useProjectStore = create((set, get) => ({
  project: null,
  projectPath: null,

  isLoaded: false,
  isLoading: false,
  error: null,

  clear: () =>
    set({
      project: null,
      projectPath: null,
      isLoaded: false,
      isLoading: false,
      error: null,
    }),

  load: async (projectPath, opts = {}) => {
    if (!projectPath) return;

    if (opts.refresh) {
      set({ isLoaded: false, isLoading: false, error: null, projectPath });
    }

    if (!opts.refresh && (get().isLoaded || get().isLoading) && get().projectPath === projectPath) {
      return;
    }

    const api = window?.api?.projectMeta;
    if (!api?.get) {
      set({ isLoaded: true, isLoading: false, error: "window.api.projectMeta.get is not available" });
      return;
    }

    set({ isLoading: true, error: null, projectPath });

    try {
      const project = await api.get(projectPath);
      set({ project, isLoaded: true, isLoading: false, error: null, projectPath });
      return project;
    } catch (e) {
      set({
        project: null,
        isLoaded: true,
        isLoading: false,
        error: e?.message || "Failed to load project.json",
        projectPath,
      });
      return null;
    }
  },
  update: async (patch, opts = {}) => {
    const api = window?.api?.projectMeta;
    if (!api?.update) {
      set({ error: "window.api.projectMeta.update is not available" });
      return null;
    }

    const projectPath = opts.projectPath || get().projectPath;
    if (!projectPath) {
      set({ error: "useProjectStore.update: no projectPath set (call load first)" });
      return null;
    }

    // optional optimistic merge (safe for simple patches)
    const prev = get().project;
    if (prev && patch && typeof patch === "object") {
      set({ project: { ...prev, ...patch } });
    }

    try {
      const next = await api.update(patch || {}, projectPath);
      set({ project: next, error: null, projectPath });
      return next;
    } catch (e) {
      // revert optimistic if we had one
      if (prev) set({ project: prev });
      set({ error: e?.message || "Failed to update project.json" });
      return null;
    }
  },

  set: async (nextMeta, opts = {}) => {
    const api = window?.api?.projectMeta;
    if (!api?.set) {
      set({ error: "window.api.projectMeta.set is not available" });
      return null;
    }

    const projectPath = opts.projectPath || get().projectPath;
    if (!projectPath) {
      set({ error: "useProjectStore.set: no projectPath set (call load first)" });
      return null;
    }

    try {
      const next = await api.set(nextMeta, projectPath);
      set({ project: next, error: null, projectPath });
      return next;
    } catch (e) {
      set({ error: e?.message || "Failed to set project.json" });
      return null;
    }
  },
}));
