// src/renderer/stores/useMenuStore.js
import { create } from "zustand";

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export const useMenuStore = create((set, get) => ({
  groups: {
    // [key]: { stack: [ {id,type,anchorRect,payload,options} ] }
  },


  // Open a new root menu (replaces the whole stack for that group)
  openRoot: (groupKey, menu) => {
    if (!groupKey) throw new Error("openRoot: groupKey required");
    const item = { id: menu.id || uid(), ...menu };

    set((s) => ({
      groups: {
        ...s.groups,
        [groupKey]: { stack: [item] },
      },
    }));

    return item.id;
  },

  // Push a submenu onto an existing group stack (creates group if missing)
  push: (groupKey, menu) => {
    if (!groupKey) throw new Error("push: groupKey required");
    const item = { id: menu.id || uid(), ...menu };

    set((s) => {
      const prev = s.groups[groupKey]?.stack || [];
      return {
        groups: {
          ...s.groups,
          [groupKey]: { stack: prev.concat([item]) },
        },
      };
    });

    return item.id;
  },

  // Replace the top menu in the stack (useful when moving submenu anchor on hover)
  replaceTop: (groupKey, menu) => {
    if (!groupKey) throw new Error("replaceTop: groupKey required");
    const item = { id: menu.id || uid(), ...menu };

    set((s) => {
      const prev = s.groups[groupKey]?.stack || [];
      if (!prev.length) {
        return { groups: { ...s.groups, [groupKey]: { stack: [item] } } };
      }
      return {
        groups: {
          ...s.groups,
          [groupKey]: { stack: prev.slice(0, -1).concat([item]) },
        },
      };
    });

    return item.id;
  },

  // Pop just the top submenu from a group
  pop: (groupKey) => {
    set((s) => {
      const prev = s.groups[groupKey]?.stack || [];
      if (!prev.length) return s;

      const nextStack = prev.slice(0, -1);
      const nextGroups = { ...s.groups };

      if (!nextStack.length) delete nextGroups[groupKey];
      else nextGroups[groupKey] = { stack: nextStack };

      return { groups: nextGroups };
    });
  },

  // Close an entire group (root + submenus)
  closeGroup: (groupKey) => {
    set((s) => {
      if (!s.groups[groupKey]) return s;
      const next = { ...s.groups };
      delete next[groupKey];
      return { groups: next };
    });
  },

  // Close everything
  closeAll: () => set({ groups: {} }),

  // Read helpers
  getGroupStack: (groupKey) => get().groups[groupKey]?.stack || [],
  isOpen: (groupKey) => (get().groups[groupKey]?.stack?.length || 0) > 0,
}));
