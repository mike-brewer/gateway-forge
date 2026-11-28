/**
 * useEntitySelection.js
 *
 * Extracted from CartographySurface.jsx — manages the `onSelectRef` handler
 * that handles single-select, multi-select (group), and additive (shift+click)
 * selection across all 6 entity types: stamps, locations, regions, roads,
 * landmasses, and text annotations.
 */

import { useEffect } from "react";

/**
 * Entity type definitions used to de-duplicate the selection logic.
 * Each entry maps a type key to its singular/plural select state keys and ref name.
 */
const ENTITY_TYPES = [
  { key: 'stamp',    singular: 'stamp',    plural: 'stamps',     refKey: 'selectedStampIdsRef' },
  { key: 'location', singular: 'location', plural: 'locations',  refKey: 'selectedLocationIdsRef' },
  { key: 'region',   singular: 'region',   plural: 'regions',    refKey: 'selectedRegionIdsRef' },
  { key: 'road',     singular: 'road',     plural: 'roads',      refKey: 'selectedRoadIdsRef' },
  { key: 'landmass', singular: 'landmass', plural: 'landmasses', refKey: 'selectedLandmassIdsRef' },
  { key: 'text',     singular: 'text',     plural: 'texts',      refKey: 'selectedTextIdsRef' },
];

// Also handle 'pin' alias → 'location'
const PIN_ALIAS = { key: 'pin', singular: 'location', plural: 'locations', refKey: 'selectedLocationIdsRef' };

/**
 * Clear all selection ID refs except the one to keep.
 */
function clearAllSelectionRefs(selRefs, keepRefKey) {
  for (const type of ENTITY_TYPES) {
    if (type.refKey !== keepRefKey) {
      selRefs[type.refKey].current = new Set();
    }
  }
}

/**
 * Get the ID of an item, handling landmass's `itemId` convention.
 */
function getItemId(item, typeKey) {
  if (typeKey === 'landmass') return item.itemId || item.id;
  return item.id;
}

export const useEntitySelection = (
  onSelectRef, setSelected, dirtyRef,
  selectedStampIdsRef, selectedLocationIdsRef, selectedRegionIdsRef,
  selectedRoadIdsRef, selectedLandmassIdsRef, selectedTextIdsRef,
) => {
  const selRefs = {
    selectedStampIdsRef,
    selectedLocationIdsRef,
    selectedRegionIdsRef,
    selectedRoadIdsRef,
    selectedLandmassIdsRef,
    selectedTextIdsRef,
  };

  useEffect(() => {
    onSelectRef.current = (params) => {
      // ── Clear selection ───────────────────────────────────────────
      if (params === null) {
        for (const type of ENTITY_TYPES) {
          selRefs[type.refKey].current = new Set();
        }
        dirtyRef.current = true;
        setSelected((prev) => { prev?.onRemove?.(); return null; });
        return;
      }

      // ── "Select All in Group" — multi-item arrays ─────────────────
      // stamps: [...] format
      if (params.stamps) {
        const ids = new Set(params.stamps.map((s) => s.id));
        clearAllSelectionRefs(selRefs, 'selectedStampIdsRef');
        selRefs.selectedStampIdsRef.current = ids;
        dirtyRef.current = true;
        setSelected((prev) => { prev?.onRemove?.(); return { stamps: params.stamps }; });
        return;
      }

      // groupItems format for each entity type (including pin alias)
      const allTypes = [...ENTITY_TYPES, PIN_ALIAS];
      for (const type of allTypes) {
        if (params[type.key]?.groupItems) {
          const items = params[type.key].groupItems;
          clearAllSelectionRefs(selRefs, type.refKey);
          selRefs[type.refKey].current = new Set(items.map((s) => getItemId(s, type.key)));
          dirtyRef.current = true;
          setSelected((prev) => { prev?.onRemove?.(); return { [type.plural]: items }; });
          return;
        }
      }

      // ── Shift+click additive toggle ───────────────────────────────
      for (const type of ENTITY_TYPES) {
        if (params.additive && params[type.singular]) {
          setSelected((prev) => {
            const prevItems = prev?.[type.plural] || (prev?.[type.singular] ? [prev[type.singular]] : []);
            const itemId = getItemId(params[type.singular], type.key);
            const exists = prevItems.find((s) => getItemId(s, type.key) === itemId);
            let next;
            if (exists) {
              next = prevItems.filter((s) => getItemId(s, type.key) !== itemId);
            } else {
              next = [...prevItems, params[type.singular]];
            }
            if (next.length === 0) {
              selRefs[type.refKey].current = new Set();
              dirtyRef.current = true;
              return null;
            }
            if (next.length === 1) {
              selRefs[type.refKey].current = new Set([getItemId(next[0], type.key)]);
              dirtyRef.current = true;
              return { [type.singular]: next[0] };
            }
            selRefs[type.refKey].current = new Set(next.map((s) => getItemId(s, type.key)));
            dirtyRef.current = true;
            return { [type.plural]: next };
          });
          return;
        }
      }

      // ── Normal single-select ──────────────────────────────────────
      for (const type of ENTITY_TYPES) {
        if (params[type.singular]) {
          selRefs[type.refKey].current = new Set([getItemId(params[type.singular], type.key)]);
        } else {
          selRefs[type.refKey].current = new Set();
        }
      }
      dirtyRef.current = true;
      setSelected((prev) => {
        prev?.onRemove?.();
        return params;
      });
    };
  }, []);
};
