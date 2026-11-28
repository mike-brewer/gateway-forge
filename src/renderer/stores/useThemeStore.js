// src/state/useThemeStore.js
import { create } from "zustand";
import { ID } from "../utils/helpers";

const EMPTY_ARRAY = Object.freeze([]);
const EMPTY_OBJECT = Object.freeze({});

function makeId(prefix = "theme") {
  // good enough for local ids; replace with crypto.randomUUID() if you want
  return ID([6,5,5,2,8]);
}

function deepClone(obj) {
  try {
    return JSON.parse(JSON.stringify(obj));
  } catch {
    return obj;
  }
}



function normalizeThemesState(raw) {
  const state = raw && typeof raw === "object" ? raw : {};
  const themes = Array.isArray(state.themes) ? state.themes : EMPTY_ARRAY;

  let activeThemeId = state.activeThemeId ?? null;

  if (activeThemeId && !themes.some((t) => t?.id === activeThemeId)) activeThemeId = null;
  if (!activeThemeId && themes[0]?.id) activeThemeId = themes[0].id;

  const activeTheme = themes.find((t) => t?.id === activeThemeId) || null;

  return { themesState: state, themes, activeThemeId, activeTheme };
}

// quick & good-enough change detector (fine for theme files)
function stableStringify(obj) {
  try {
    return JSON.stringify(obj);
  } catch {
    return "";
  }
}

export const useThemeStore = create((set, get) => ({
  // ---- committed (persisted) ----
  themesState: null,
  themes: EMPTY_ARRAY,
  activeThemeId: null,
  activeTheme: null,

  // ---- draft (local only) ----
  isDraft: false,
  draftThemesState: null,
  draftThemes: EMPTY_ARRAY,
  draftActiveThemeId: null,
  draftActiveTheme: null,

  isLoaded: false,
  isLoading: false,
  error: null,

  clear: () => set({
    themesState: null,
    themes: EMPTY_ARRAY,
    activeThemeId: null,
    activeTheme: null,
    isDraft: false,
    draftThemesState: null,
    draftThemes: EMPTY_ARRAY,
    draftActiveThemeId: null,
    draftActiveTheme: null,
    isLoaded: false,
    isLoading: false,
    error: null,
  }),

  // ---- getters (UI should use these; they read draft-first) ----
  getAll: () => (get().isDraft ? get().draftThemes : get().themes),
  getActive: () => (get().isDraft ? get().draftActiveTheme : get().activeTheme),
  getColors: () => (get().isDraft ? get().draftActiveTheme?.colors : get().activeTheme?.colors) || EMPTY_OBJECT,
  getThemeById: (id) => {
    const list = get().isDraft ? get().draftThemes : get().themes;
    return list.find((t) => t?.id === id) || null;
  },

  // ---- draft state helpers ----
  hasDraftChanges: () => {
    if (!get().isDraft) return false;
    // compare draft vs committed snapshots
    const a = stableStringify(get().themesState);
    const b = stableStringify(get().draftThemesState);
    return a !== b;
  },

  beginDraft: () => {
    const { themesState, themes, activeThemeId, activeTheme } = get();
    // if already drafting, no-op
    if (get().isDraft) return;

    // copy committed -> draft (themesState should be treated as immutable anyway)
    const baseState = themesState ? { ...themesState } : { themes: [], activeThemeId: null };

    set({
      isDraft: true,
      draftThemesState: baseState,
      draftThemes: Array.isArray(themes) ? themes.map((t) => ({ ...t })) : EMPTY_ARRAY,
      draftActiveThemeId: activeThemeId,
      draftActiveTheme: activeTheme ? { ...activeTheme } : null,
      error: null,
    });
  },

  discardDraft: () => {
    // revert draft -> committed view
    set({
      isDraft: false,
      draftThemesState: null,
      draftThemes: EMPTY_ARRAY,
      draftActiveThemeId: null,
      draftActiveTheme: null,
      error: null,
    });
  },

  // persist draft to disk (commits it)
  saveDraft: async () => {
    if (!get().isDraft) return true;

    const api = window?.api?.themes;
    if (!api?.update) {
      set({ error: "window.api.themes.update is not available" });
      return false;
    }

    // Build patch from draft
    const patch = {
      themes: get().draftThemes,
      activeThemeId: get().draftActiveThemeId,
    };

    const committed = await get().update(patch);
    if (!committed) return false;

    // Draft is now committed
    set({
      isDraft: false,
      draftThemesState: null,
      draftThemes: EMPTY_ARRAY,
      draftActiveThemeId: null,
      draftActiveTheme: null,
      error: null,
    });

    return true;
  },

  // ---- load persisted themes.json once ----
  load: async () => {
    if (get().isLoaded || get().isLoading) return;

    const themesApi = window?.api?.themes;
    if (!themesApi || typeof themesApi.get !== "function") {
      set({
        isLoaded: true,
        isLoading: false,
        error: "window.api.themes.get is not available (preload not wired?)",
      });
      return;
    }

    set({ isLoading: true, error: null });

    try {
      const raw = await themesApi.get();
      const next = normalizeThemesState(raw);

      if (!next.activeTheme) {
        next.activeTheme = next.themesState[0] || null;
        next.activeThemeId = next.activeTheme?.id || null;
      }

      set({
        ...next,
        isLoaded: true,
        isLoading: false,
        error: null,
      });
    } catch (e) {
      set({
        themesState: null,
        themes: EMPTY_ARRAY,
        activeThemeId: null,
        activeTheme: null,
        isLoaded: true,
        isLoading: false,
        error: e?.message || "Failed to load themes.json",
      });
    }
  },

  // ---- persist patch to themes.json via main process ----
  update: async (patch) => {
    const themesApi = window?.api?.themes;
    if (!themesApi || typeof themesApi.update !== "function") {
      set({ error: "window.api.themes.update is not available" });
      return null;
    }

    try {
      const rawNext = await themesApi.update(patch);
      const next = normalizeThemesState(rawNext);

      set({ ...next, error: null });

      // If user is currently drafting, keep draft as-is (don™t overwrite)
      return rawNext;
    } catch (e) {
      set({ error: e?.message || "Failed to update themes.json" });
      return null;
    }
  },

  // ---- committed change (persists) ----
  setActiveThemeId: async (themeId) => {
    const theme = get().themes.find((t) => t?.id === themeId) || null;
    if (!theme) {
      set({ error: "Theme not found" });
      return false;
    }

    set({ activeThemeId: themeId, activeTheme: theme, error: null });

    const res = await get().update({ activeThemeId: themeId });
    return !!res;
  },

  // ---- LOCAL ONLY changes (draft required, but can auto-begin) ----
  setActiveThemeIdLocal: (themeId) => {
    if (!get().isDraft) get().beginDraft();

    const themes = get().draftThemes;
    const theme = themes.find((t) => t?.id === themeId) || null;
    if (!theme) {
      set({ error: "Theme not found" });
      return false;
    }

    // update draft snapshot + derived
    set({
      draftActiveThemeId: themeId,
      draftActiveTheme: theme,
      draftThemesState: {
        ...(get().draftThemesState || {}),
        activeThemeId: themeId,
      },
      error: null,
    });

    return true;
  },

  updateTheme: async (themeId, patch) => {
    // committed update (persists) ” same as your current behavior
    const { themes } = get();
    const idx = themes.findIndex((t) => t?.id === themeId);
    if (idx === -1) {
      set({ error: "Theme not found" });
      return null;
    }

    const nextThemes = themes.map((t) => (t?.id === themeId ? { ...t, ...patch } : t));

    const activeThemeId = get().activeThemeId;
    set({
      themes: nextThemes,
      activeTheme: activeThemeId === themeId ? nextThemes[idx] : get().activeTheme,
      error: null,
    });

    const res = await get().update({ themes: nextThemes });
    if (!res) return null;

    return nextThemes[idx];
  },

  updateThemeLocal: (themeId, patch) => {
    if (!get().isDraft) get().beginDraft();

    const themes = get().draftThemes;
    const idx = themes.findIndex((t) => t?.id === themeId);
    if (idx === -1) {
      set({ error: "Theme not found" });
      return null;
    }

    const nextThemes = [...themes.map((t) => (t?.id === themeId ? { ...t, ...patch } : t))];
    const activeId = get().draftActiveThemeId;
    set({
      draftThemes: nextThemes,
      draftActiveTheme: activeId === themeId ? nextThemes[idx] : get().draftActiveTheme,
      draftThemesState: {
        ...(get().draftThemesState || {}),
        themes: nextThemes,
      },
      error: null,
    });

    return nextThemes[idx];
  },

  createThemeLocal: ({ name = "New Theme", baseThemeId = null, colors = null } = {}) => {
    if (!get().isDraft) get().beginDraft();

    const existing = get().draftThemes;
    const base =
      (baseThemeId && existing.find((t) => t?.id === baseThemeId)) ||
      get().draftActiveTheme ||
      null;

    const newTheme = {
      id: makeId("theme"),
      name,
      // copy colors from base unless explicitly provided
      colors: colors ? { ...colors } : deepClone(base?.colors || {}),
      // any other theme fields you use:
      // meta: {},
    };

    const nextThemes = [...existing, newTheme];

    set({
      draftThemes: nextThemes,
      draftActiveThemeId: newTheme.id,        // optional: auto-select new theme
      draftActiveTheme: newTheme,
      draftThemesState: {
        ...(get().draftThemesState || {}),
        themes: nextThemes,
        activeThemeId: newTheme.id,           // keep draft snapshot consistent
      },
      error: null,
    });

    return newTheme;
  },

  deleteThemeLocal: (themeId) => {
    if (!themeId) return false;
    if (!get().isDraft) get().beginDraft();

    const existing = get().draftThemes;
    // Must have at least 1 theme remaining
    if (existing.length <= 1) return false;

    const nextThemes = existing.filter((t) => t?.id !== themeId);
    if (nextThemes.length === existing.length) return false; // theme not found

    // If we deleted the active draft theme, switch to the first remaining
    const wasActive = get().draftActiveThemeId === themeId;
    const newActiveId = wasActive
      ? (nextThemes[0]?.id || null)
      : get().draftActiveThemeId;
    const newActive = nextThemes.find((t) => t?.id === newActiveId) || nextThemes[0] || null;

    set({
      draftThemes: nextThemes,
      draftActiveThemeId: newActive?.id || null,
      draftActiveTheme: newActive,
      draftThemesState: {
        ...(get().draftThemesState || {}),
        themes: nextThemes,
        activeThemeId: newActive?.id || null,
      },
      error: null,
    });

    return true;
  },

}));
