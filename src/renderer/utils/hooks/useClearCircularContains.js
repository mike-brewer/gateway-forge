// src/utils/hooks/useClearCircularContains.js
import { useEffect, useRef, useState } from "react";
import { useRelationsStore } from "../../stores/useRelationsStore";

const EMPTY_OBJ = Object.freeze({});






function buildContainsAdjacency(byTypeBySourceContains, relationById) {
  // adjacency: { [sourceId]: [{ targetId, relId }] }
  const adj = {};

  for (const sourceId in (byTypeBySourceContains || EMPTY_OBJ)) {
    const relIds = byTypeBySourceContains[sourceId];
    if (!Array.isArray(relIds) || relIds.length === 0) continue;

    for (const relId of relIds) {
      const rel = relationById[relId];
      if (!rel) continue;
      if (rel.deleted_at != null) continue;
      if (rel.type !== "contains") continue;

      const tgt = rel.target;
      if (!tgt) continue;

      if (!adj[sourceId]) adj[sourceId] = [];
      adj[sourceId].push({ targetId: tgt, relId });
    }
  }

  return adj;
}






function findCycleEdgesToRemove(adj) {
  // We will remove "back edges" (the edge that points to a node already in the current recursion stack)
  const visited = new Set();
  const inStack = new Set();
  const edgesToRemove = new Set();

  // For path stack membership checks
  function dfs(nodeId) {
    visited.add(nodeId);
    inStack.add(nodeId);

    const edges = adj[nodeId] || [];
    for (const { targetId, relId } of edges) {
      if (edgesToRemove.has(relId)) continue;

      if (!visited.has(targetId)) {
        dfs(targetId);
      } else if (inStack.has(targetId)) {
        // cycle detected: nodeId -> targetId closes a loop
        edgesToRemove.add(relId);
      }
    }

    inStack.delete(nodeId);
  }

  for (const nodeId in adj) {
    if (!visited.has(nodeId)) dfs(nodeId);
  }

  return Array.from(edgesToRemove);
}









/**
 * High-level guard that removes cyclic "contains" relations (non-deleted only).
 *
 * Usage: call once near the top of your app (after relations are loaded).
 * It deletes only relations that close a cycle. Entities are untouched.
 */
export function useClearCircularContains({ enabled = true, debounceMs = 250, maxDeletesPerRun = 50 } = {}) {
  const isLoaded = useRelationsStore((s) => s.isLoaded);
  const relationById = useRelationsStore((s) => s.byId);
  const containsBySource = useRelationsStore((s) => s.byTypeBySource?.contains ?? EMPTY_OBJ);

  const deleteRelation = useRelationsStore((s) => s.delete);

  const runningRef = useRef(false);
  const timerRef = useRef(null);

  const [lastRunAt, setLastRunAt] = useState(null);
  const [lastRemoved, setLastRemoved] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    if (!isLoaded) return;

    // debounce
    if (timerRef.current) clearTimeout(timerRef.current);

    timerRef.current = setTimeout(async () => {
      if (runningRef.current) return;
      runningRef.current = true;

      try {
        const adj = buildContainsAdjacency(containsBySource, relationById);
        const toRemove = findCycleEdgesToRemove(adj);

        let removed = 0;
        for (const relId of toRemove.slice(0, maxDeletesPerRun)) {
          const ok = await deleteRelation(relId);
          if (ok) removed += 1;
        }

        setLastRunAt(Date.now());
        setLastRemoved(removed);
      } catch (err) {
        console.error("[useClearCircularContains] failed:", err);
      } finally {
        runningRef.current = false;
      }
    }, debounceMs);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
    };
  }, [enabled, isLoaded, containsBySource, relationById, deleteRelation, debounceMs, maxDeletesPerRun]);

  return { lastRunAt, lastRemoved };
}
