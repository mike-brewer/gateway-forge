import { create } from 'zustand';

/**
 * Clipboard store for copying/pasting editor sections across documents and layouts.
 * Sections are stored as plain objects; new IDs are assigned at paste time so the
 * same clipboard can be pasted multiple times without ID collisions.
 */
export const useSectionClipboard = create((set) => ({
    sections: [],
    setSections: (sections) => set({ sections }),
    clear: () => set({ sections: [] }),
}));
