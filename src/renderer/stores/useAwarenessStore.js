import { useRef } from "react";
import { create } from "zustand";

/**
 * Awareness store — tracks what each online user is currently viewing
 * (entity + workspace per layout pane).  Updated via IPC from the main
 * process whenever the server broadcasts an awareness message.
 *
 * Shape of `users`:
 *   { [userId]: { displayName, photoURL, views: [{ entityId, workspace }] } }
 */
export const useAwarenessStore = create((set) => ({
  /** @type {Record<string, { displayName: string|null, photoURL: string|null, views: { entityId: string, workspace: string }[] }>} */
  users: {},

  /** Replace the full awareness map (called on every server awareness broadcast) */
  setAwareness: (users) => set({ users: users || {} }),

  /** Clear awareness (e.g. on disconnect) */
  clear: () => set({ users: {} }),
}));

const EMPTY = [];

/** Structural equality for viewer arrays */
function viewersEqual(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].userId !== b[i].userId || a[i].displayName !== b[i].displayName || a[i].photoURL !== b[i].photoURL || a[i].email !== b[i].email) return false;
  }
  return true;
}

/**
 * Selector hook — returns a cached array of { userId, displayName, photoURL }
 * for users (other than `excludeUserId`) who have a view matching the
 * given entityId + workspace.
 */
export function useViewers(entityId, workspace, excludeUserId) {
  const prevRef = useRef(EMPTY);

  return useAwarenessStore((s) => {
    if (!entityId || !workspace) return EMPTY;
    const result = [];
    for (const [uid, data] of Object.entries(s.users)) {
      if (uid === excludeUserId) continue;
      if (!data?.views) continue;
      for (const v of data.views) {
        if (v.entityId === entityId && v.workspace === workspace) {
          result.push({ userId: uid, displayName: data.displayName, photoURL: data.photoURL, email: data.email });
          break;
        }
      }
    }
    if (result.length === 0) { prevRef.current = EMPTY; return EMPTY; }
    // Return the same reference if content hasn't changed (required by useSyncExternalStore)
    if (viewersEqual(result, prevRef.current)) return prevRef.current;
    prevRef.current = result;
    return result;
  });
}

/**
 * Selector hook — returns all online users (other than `excludeUserId`) who
 * have ANY view in the given workspace type.  Includes full view details so
 * a presence menu can show entity + pane info without extra store lookups.
 *
 * Returns: { userId, displayName, photoURL, email, views: [...] }[]
 */
export function useWorkspaceViewers(workspace, excludeUserId) {
  const prevRef = useRef(EMPTY);

  return useAwarenessStore((s) => {
    if (!workspace) return EMPTY;
    const result = [];
    for (const [uid, data] of Object.entries(s.users)) {
      if (uid === excludeUserId) continue;
      if (!data?.views) continue;
      const matching = data.views.filter((v) => v.workspace === workspace);
      if (matching.length > 0) {
        result.push({
          userId: uid,
          displayName: data.displayName,
          photoURL: data.photoURL,
          email: data.email,
          views: matching,
        });
      }
    }
    if (result.length === 0) { prevRef.current = EMPTY; return EMPTY; }
    // Structural equality check to avoid unnecessary re-renders
    if (
      prevRef.current.length === result.length &&
      prevRef.current.every((p, i) => p.userId === result[i].userId && p.displayName === result[i].displayName)
    ) return prevRef.current;
    prevRef.current = result;
    return result;
  });
}
