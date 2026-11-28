import { create } from "zustand";

/**
 * Shared store for project members.
 *
 * Shape of each member:
 *   { uid, displayName, email, photoURL, isOwner, canEdit, canStoreLocally, joinedAt }
 */
export const useMembersStore = create((set) => ({
  /** @type {Record<string, { uid: string, displayName: string, email: string, photoURL: string, isOwner: boolean, canEdit: boolean, canStoreLocally: boolean, joinedAt: any }>} */
  byUid: {},

  /** @type {Array} Sorted member list */
  list: [],

  setMembers: (listOrFn) =>
    set((state) => {
      const list =
        typeof listOrFn === "function" ? listOrFn(state.list) : listOrFn;
      const byUid = {};
      for (const m of list) byUid[m.uid] = m;
      return { list, byUid };
    }),

  clear: () => set({ byUid: {}, list: [] }),
}));

/** Selector hook — returns a single member by uid, or null */
export const useMember = (uid) =>
  useMembersStore((s) => s.byUid[uid] || null);
