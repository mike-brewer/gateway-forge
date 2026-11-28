import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";


const FileSelectionContext = createContext(null);


/**
 * Tracks multi-select state for file rows.
 *
 * - Click         → select only that file (clear others)
 * - Shift+Click   → range-select from last-clicked to current
 * - Ctrl/Cmd+Click→ toggle a single file without clearing others
 *
 * The provider needs a flat ordered list of all visible relFiles paths
 * so it can compute shift-click ranges.
 */
export function FileSelectionProvider({ children }) {
    const [selectedPaths, setSelectedPaths] = useState(new Set());
    const lastClickedRef = useRef(null);
    // Flat ordered list of all visible relFiles paths (set by FilesSidebar)
    const orderedPathsRef = useRef([]);

    const setOrderedPaths = useCallback((paths) => {
        orderedPathsRef.current = paths;
    }, []);

    const select = useCallback((relFiles, e) => {
        const isShift = e?.shiftKey;
        const isMeta = e?.ctrlKey || e?.metaKey;

        setSelectedPaths((prev) => {
            const next = new Set(prev);

            if (isShift && lastClickedRef.current) {
                // Range select
                const ordered = orderedPathsRef.current;
                const startIdx = ordered.indexOf(lastClickedRef.current);
                const endIdx = ordered.indexOf(relFiles);
                if (startIdx !== -1 && endIdx !== -1) {
                    const lo = Math.min(startIdx, endIdx);
                    const hi = Math.max(startIdx, endIdx);
                    for (let i = lo; i <= hi; i++) {
                        next.add(ordered[i]);
                    }
                } else {
                    next.add(relFiles);
                }
            } else if (isMeta) {
                // Toggle
                if (next.has(relFiles)) next.delete(relFiles);
                else next.add(relFiles);
            } else {
                // Single select (clear others)
                next.clear();
                next.add(relFiles);
            }

            return next;
        });

        lastClickedRef.current = relFiles;
    }, []);

    const clearSelection = useCallback(() => {
        setSelectedPaths(new Set());
        lastClickedRef.current = null;
    }, []);

    const isSelected = useCallback((relFiles) => selectedPaths.has(relFiles), [selectedPaths]);

    const value = useMemo(() => ({
        selectedPaths,
        setSelectedPaths,
        select,
        clearSelection,
        isSelected,
        setOrderedPaths,
    }), [selectedPaths, select, clearSelection, isSelected, setOrderedPaths]);

    return (
        <FileSelectionContext.Provider value={value}>
            {children}
        </FileSelectionContext.Provider>
    );
}


export function useFileSelection() {
    return useContext(FileSelectionContext);
}
