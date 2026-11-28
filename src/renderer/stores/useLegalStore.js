import { create } from "zustand";

export const useLegalStore = create((set) => ({
  /** null | 'privacy' | 'terms' */
  activePage: null,

  open: (page) => set({ activePage: page }),
  close: () => set({ activePage: null }),
}));
