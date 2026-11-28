import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

const HistoryContext = createContext(null);

export const HistoryProvider = ({ children, maxEntries = 200 }) => {
  // { [scopeId]: { past: [], future: [] } }
  const [byScope, setByScope] = useState({});
  const [currentScope, setCurrentScope] = useState(null);
  // ref mirrors latest rendered byScope so undo/redo can read
  // entries outside the setState updater (avoids side-effects in render phase)
  const byScopeRef = useRef(byScope);
  byScopeRef.current = byScope;
  // current œactive scope inside this provider instance

  const setScope = useCallback((scopeId) => {
    const key = scopeId == null ? null : String(scopeId);
    setCurrentScope(key);

    // lazily ensure the scope exists so canUndo/canRedo works immediately
    if (key) {
      setByScope(prev => {
        if (prev[key]) return prev;
        return { ...prev, [key]: { past: [], future: [] } };
      });
    }
  }, []);

  const pushHistory = useCallback((entry) => {
    const key = currentScope;
    if (!key) return; // no active scope; ignore

    setByScope(prev => {
      const scope = prev[key] || { past: [], future: [] };
      const pastNext = [...scope.past, entry];
      return {
        ...prev,
        [key]: {
          past: pastNext.length > maxEntries
            ? pastNext.slice(pastNext.length - maxEntries)
            : pastNext,
          future: [], // new operation clears redo
        },
      };
    });
  }, [maxEntries, currentScope]);

  const undo = useCallback(() => {
    const key = currentScope;
    if (!key) return;

    // read entry from ref so side-effect runs outside the setState updater
    const scope = byScopeRef.current[key];
    if (!scope || scope.past.length === 0) return;
    const entry = scope.past[scope.past.length - 1];

    entry?.undo?.();

    setByScope(prev => {
      const s = prev[key];
      if (!s || s.past.length === 0) return prev;
      return {
        ...prev,
        [key]: {
          past: s.past.slice(0, -1),
          future: [...s.future, s.past[s.past.length - 1]],
        },
      };
    });
  }, [currentScope]);

  const redo = useCallback(() => {
    const key = currentScope;
    if (!key) return;

    // read entry from ref so side-effect runs outside the setState updater
    const scope = byScopeRef.current[key];
    if (!scope || scope.future.length === 0) return;
    const entry = scope.future[scope.future.length - 1];

    entry?.redo?.();

    setByScope(prev => {
      const s = prev[key];
      if (!s || s.future.length === 0) return prev;
      return {
        ...prev,
        [key]: {
          past: [...s.past, s.future[s.future.length - 1]],
          future: s.future.slice(0, -1),
        },
      };
    });
  }, [currentScope]);

  const clearHistory = useCallback(() => {
    const key = currentScope;
    if (!key) return;

    setByScope(prev => {
      if (!prev[key]) return prev;
      return { ...prev, [key]: { past: [], future: [] } };
    });
  }, [currentScope]);

  const clearAll = useCallback(() => setByScope({}), []);

  // âœ… derived booleans for the *current* scope
  const canUndo = useMemo(() => {
    const key = currentScope;
    if (!key) return false;
    return (byScope[key]?.past?.length || 0) > 0;
  }, [byScope, currentScope]);

  const canRedo = useMemo(() => {
    const key = currentScope;
    if (!key) return false;
    return (byScope[key]?.future?.length || 0) > 0;
  }, [byScope, currentScope]);

  const value = useMemo(() => ({
    setScope,

    pushHistory,
    undo,
    redo,

    canUndo,
    canRedo,

    clearHistory,
    clearAll,
  }), [setScope, pushHistory, undo, redo, canUndo, canRedo, clearHistory, clearAll]);

  return <HistoryContext.Provider value={value}>{children}</HistoryContext.Provider>;
};

export const useHistory = () => useContext(HistoryContext);
