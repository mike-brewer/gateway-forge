// src/renderer/stores/useNotificationStore.js
import { create } from "zustand";

export const useNotificationStore = create((set, get) => ({
  notifications: [],
  
  notify: (notification) => {
    const id = Math.random().toString(36).slice(2, 10);
    const newNotif = { 
      id, 
      type: 'info', // 'success', 'error', 'warning', 'info'
      autoHide: true,
      duration: 4000,
      ...notification 
    };
    
    set((state) => ({
      notifications: [...state.notifications, newNotif]
    }));

    // Auto-remove if specified
    if (newNotif.autoHide) {
      setTimeout(() => {
        get().removeNotification(id);
      }, newNotif.duration);
    }

    return id;
  },

  removeNotification: (id) => {
    set((state) => ({
      notifications: state.notifications.filter(n => n.id !== id)
    }));
  },

  clear: () => set({ notifications: [] })
}));