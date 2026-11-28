import { create } from "zustand";

/**
 * Stores the current user's cursor position and detected markdown section
 * for each entity they have open in the editor workspace.
 *
 * Shape:
 *   byEntityId: {
 *     [entityId]: { cursor: { line: number, ch: number }, section: string | null }
 *   }
 *
 * This is renderer-only and ephemeral — not persisted.
 * Written to by WriteMarkdownEditor.
 */
export const useCursorStore = create((set) => ({
  byEntityId: {},

  setCursor: (entityId, data) =>
    set((s) => ({
      byEntityId: { ...s.byEntityId, [entityId]: data },
    })),

  clearCursor: (entityId) =>
    set((s) => {
      const next = { ...s.byEntityId };
      delete next[entityId];
      return { byEntityId: next };
    }),

  clear: () => set({ byEntityId: {} }),
}));
