import { create } from "zustand";
import { useStateStore } from "./useStateStore";

// Recursively merge `source` into `target`, returning a new object.
// Arrays are merged element-by-element by index; null/undefined source
// slots are skipped so sparse layout snapshots don't wipe existing slots.
const deepMerge = (target, source) => {
    if (source === null || source === undefined) return target;
    if (Array.isArray(source)) {
        if (!Array.isArray(target)) return source;
        const result = [...target];
        source.forEach((sv, i) => {
            if (sv === null || sv === undefined) return; // sparse — keep target slot
            if (sv && typeof sv === 'object' && !Array.isArray(sv) &&
                target[i] && typeof target[i] === 'object' && !Array.isArray(target[i])) {
                result[i] = deepMerge(target[i], sv);
            } else {
                result[i] = sv;
            }
        });
        return result;
    }
    if (typeof source !== 'object') return source;
    if (!target || typeof target !== 'object' || Array.isArray(target)) return source;
    const result = { ...target };
    for (const key of Object.keys(source)) {
        // Explicitly null values in the snapshot should overwrite (not be skipped)
        if (source[key] === null || source[key] === undefined) {
            result[key] = source[key];
        } else {
            result[key] = deepMerge(target[key], source[key]);
        }
    }
    return result;
};

// Apply a step's stateSnapshot by deep-merging it into the current state.
// This keeps any state keys not mentioned in the snapshot intact, allowing
// lightweight, non-obstructive state changes between sequence steps.
const applySnapshot = (step) => {
    if (!step?.stateSnapshot) return;
    const current = useStateStore.getState().state;
    const merged = current ? deepMerge(current, step.stateSnapshot) : step.stateSnapshot;
    useStateStore.getState().update(merged);
};

export const useSequenceStore = create((set, get) => ({
    sequence: null,           // array of steps
    stepIndex: 0,             // current step index
    onUpdateStep: null,       // write-back callback (stepId, patch) => void
    sessionKey: 0,            // bumped on every prepare() so consumers can reset session state
    linkedSequences: null,    // [{ entityId, sectionId, label }] — "go here next" links
    ownerEntityId: null,      // id of the entity/relation/doc that owns the active sequence
    sequenceName: null,       // display name of the sequence section

    prepare: (sequence, onUpdateStep = null, linkedSequences = null, meta = {}) => {
        const steps = [...sequence];
        const { ownerEntityId = null, sequenceName = null } = meta;
        set(s => ({ sequence: steps, stepIndex: 0, onUpdateStep, sessionKey: s.sessionKey + 1, linkedSequences: linkedSequences ?? null, ownerEntityId, sequenceName }));
        applySnapshot(steps[0]);
    },

    next: () => {
        const { sequence, stepIndex } = get();
        if (!sequence) return;
        const nextIndex = stepIndex + 1;
        if (nextIndex >= sequence.length) return;
        set({ stepIndex: nextIndex });
        applySnapshot(sequence[nextIndex]);
    },

    prev: () => {
        const { sequence, stepIndex } = get();
        if (!sequence) return;
        const prevIndex = stepIndex - 1;
        if (prevIndex < 0) return;
        set({ stepIndex: prevIndex });
        applySnapshot(sequence[prevIndex]);
    },

    updateStepInSequence: (stepId, patch) => {
        const { sequence, onUpdateStep } = get();
        if (!sequence) return;
        const nextSequence = sequence.map(s => s?.id === stepId ? { ...s, ...patch } : s);
        set({ sequence: nextSequence });
        if (onUpdateStep) onUpdateStep(stepId, patch);
    },

    // Sync from the properties panel → store only, no write-back callback
    patchSequenceStep: (stepId, patch) => {
        const { sequence } = get();
        if (!sequence) return;
        const nextSequence = sequence.map(s => s?.id === stepId ? { ...s, ...patch } : s);
        set({ sequence: nextSequence });
    },

    // Append a new step to the live sequence (no write-back — caller already persisted it)
    appendStepToSequence: (step) => {
        const { sequence } = get();
        if (!sequence) return;
        set({ sequence: [...sequence, step] });
    },

    // Remove a step from the live sequence, adjusting stepIndex if needed
    removeStepFromSequence: (stepId) => {
        const { sequence, stepIndex } = get();
        if (!sequence) return;
        const nextSequence = sequence.filter(s => s?.id !== stepId);
        if (nextSequence.length === 0) {
            set({ sequence: null, stepIndex: 0 });
            return;
        }
        const removedIndex = sequence.findIndex(s => s?.id === stepId);
        const nextIndex = removedIndex <= stepIndex ? Math.max(0, stepIndex - 1) : stepIndex;
        set({ sequence: nextSequence, stepIndex: nextIndex });
    },

    // Replace the full sequence array (e.g. after a reorder), preserving stepIndex by step id
    syncSequenceSteps: (steps) => {
        const { sequence, stepIndex } = get();
        if (!sequence) return;
        const currentId = sequence[stepIndex]?.id;
        const nextIndex = currentId ? Math.max(0, steps.findIndex(s => s?.id === currentId)) : stepIndex;
        set({ sequence: [...steps], stepIndex: nextIndex });
    },

    reset: () => set({ sequence: null, stepIndex: 0, onUpdateStep: null, linkedSequences: null, ownerEntityId: null, sequenceName: null }),
}));