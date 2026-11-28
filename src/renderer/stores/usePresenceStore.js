import { create } from "zustand";

/**
 * Lightweight presence store — tracks which user IDs are currently
 * connected to the collaboration room.  Updated via IPC from the
 * main process whenever the server broadcasts a presence message.
 */
export const usePresenceStore = create((set) => ({
  /** @type {string[]} Array of Firebase user IDs currently online */
  onlineUserIds: [],

  /** Replace the full online set (called on every server presence broadcast) */
  setOnline: (userIds) => set({ onlineUserIds: userIds || [] }),

  /** Clear presence (e.g. on disconnect) */
  clear: () => set({ onlineUserIds: [] }),
}));

/** Selector hook — returns true if a given userId is currently online */
export const useIsUserOnline = (userId) =>
  usePresenceStore((s) => s.onlineUserIds.includes(userId));
