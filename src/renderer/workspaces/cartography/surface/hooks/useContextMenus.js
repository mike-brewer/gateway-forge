/**
 * useContextMenus.js
 *
 * Extracted from CartographySurface.jsx — context menu builders for regions,
 * roads, pins, and text annotations.  Also includes the timestamp menu
 * section builder shared across entity types.
 */

import { useCallback } from "react";
import { useMenuStore } from "../../../../stores/useMenuStore";
import { useStateStore } from "../../../../stores/useStateStore";
import { hasTimestamps, enableTimestamps, disableTimestamps, upsertTimestamp, removeTimestamp } from "../utils/timestamps";


/**
 * Builds a timestamp context-menu section for a given item + layer.
 */
export const useTimestampMenuSection = (
  currentAbsRef, layoutDateRef, calendarRef,
  mapLayersRef, updateLayerRef, pushHistoryRef,
  colors,
) => {
  return useCallback((item, layer, menuId) => {
    const abs = currentAbsRef.current;
    const date = layoutDateRef.current;
    const cal = calendarRef.current;
    if (abs == null || !date || !cal) return [];

    const closeMenu = useMenuStore.getState().closeGroup;
    const tsEnabled = hasTimestamps(item);
    const options = [];

    if (!tsEnabled) {
      options.push({
        label: 'Enable Timestamps',
        icon: 'time',
        action: () => {
          const layers = mapLayersRef.current || [];
          const l = layers.find((x) => x.id === layer.id);
          if (!l) return;
          const oldCollection = [...(l.collection || [])];
          const newCollection = (l.collection || []).map((c) =>
            c.id === item.id ? enableTimestamps(c, date, abs) : c
          );
          updateLayerRef.current(layer.id, { collection: newCollection });
          pushHistoryRef.current?.({
            type: 'Enable Timestamps',
            undo: () => updateLayerRef.current(layer.id, { collection: oldCollection }),
            redo: () => updateLayerRef.current(layer.id, { collection: newCollection }),
          });
          closeMenu(menuId);
        },
      });
    } else {
      options.push({
        label: 'Save Position for Date',
        icon: 'add_event',
        action: () => {
          const layers = mapLayersRef.current || [];
          const l = layers.find((x) => x.id === layer.id);
          if (!l) return;
          const oldCollection = [...(l.collection || [])];
          const fresh = (l.collection || []).find((c) => c.id === item.id);
          if (!fresh) return;
          const patch = { x: fresh.x ?? 0, y: fresh.y ?? 0 };
          if (fresh.points) patch.points = fresh.points;
          const newCollection = (l.collection || []).map((c) =>
            c.id === item.id ? upsertTimestamp(c, date, abs, patch) : c
          );
          updateLayerRef.current(layer.id, { collection: newCollection });
          pushHistoryRef.current?.({
            type: 'Save Timestamp',
            undo: () => updateLayerRef.current(layer.id, { collection: oldCollection }),
            redo: () => updateLayerRef.current(layer.id, { collection: newCollection }),
          });
          closeMenu(menuId);
        },
      });

      const hasAtDate = item.timestamps?.some((t) => t.abs === abs);
      if (hasAtDate) {
        options.push({
          label: 'Remove Timestamp at Date',
          icon: 'event_busy',
          action: () => {
            const layers = mapLayersRef.current || [];
            const l = layers.find((x) => x.id === layer.id);
            if (!l) return;
            const oldCollection = [...(l.collection || [])];
            const newCollection = (l.collection || []).map((c) =>
              c.id === item.id ? removeTimestamp(c, abs) : c
            );
            updateLayerRef.current(layer.id, { collection: newCollection });
            pushHistoryRef.current?.({
              type: 'Remove Timestamp',
              undo: () => updateLayerRef.current(layer.id, { collection: oldCollection }),
              redo: () => updateLayerRef.current(layer.id, { collection: newCollection }),
            });
            closeMenu(menuId);
          },
        });
      }

      options.push({
        label: 'Disable Timestamps',
        icon: 'time_off',
        color: colors?.red,
        action: () => {
          const layers = mapLayersRef.current || [];
          const l = layers.find((x) => x.id === layer.id);
          if (!l) return;
          const oldCollection = [...(l.collection || [])];
          const newCollection = (l.collection || []).map((c) =>
            c.id === item.id ? disableTimestamps(c) : c
          );
          updateLayerRef.current(layer.id, { collection: newCollection });
          pushHistoryRef.current?.({
            type: 'Disable Timestamps',
            undo: () => updateLayerRef.current(layer.id, { collection: oldCollection }),
            redo: () => updateLayerRef.current(layer.id, { collection: newCollection }),
          });
          closeMenu(menuId);
        },
      });
    }

    return [{ bottomBorder: true, options }];
  }, [colors]);
};


/**
 * Open an entity in the current workspace layout.
 */
export const useOpenInWorkspace = (layoutIndex) => {
  return useCallback((entityId) => {
    const updateLayout = useStateStore.getState().updateLayout;
    updateLayout(layoutIndex, { entityId });
    useMenuStore.getState().closeGroup('region-context-menu');
    useMenuStore.getState().closeGroup('road-context-menu');
    useMenuStore.getState().closeGroup('pin-context-menu');
  }, [layoutIndex]);
};


// ── Shared helper: build "Select All in Group" + "Move to Layer" sections ──

function buildGroupSelectSection(item, layer, typeKey, onSelectRef, closeMenuId) {
  const closeMenu = useMenuStore.getState().closeGroup;
  const options = [];

  if (item.group) {
    options.push({
      label: 'Select All in Group',
      icon: 'selectAll',
      action: () => {
        const groupItems = (layer.collection || [])
          .filter((s) => s.group === item.group)
          .map((s) => ({ ...s, layerId: layer.id }));
        if (groupItems.length) {
          onSelectRef.current?.({ [typeKey]: { ...item, layerId: layer.id, groupItems } });
        }
        closeMenu(closeMenuId);
      },
    });
  } else {
    options.push({
      label: 'Select All Ungrouped',
      icon: 'selectAll',
      action: () => {
        const ungrouped = (layer.collection || [])
          .filter((s) => !s.group)
          .map((s) => ({ ...s, layerId: layer.id }));
        if (ungrouped.length) {
          onSelectRef.current?.({ [typeKey]: { ...item, layerId: layer.id, groupItems: ungrouped } });
        }
        closeMenu(closeMenuId);
      },
    });
  }

  return options;
}

function buildDeleteSection(item, layer, selectedIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef, onSelectRef, closeMenuId, colors, labelSingular, labelPlural) {
  const closeMenu = useMenuStore.getState().closeGroup;
  const count = selectedIdsRef.current?.size;
  return {
    label: count > 1 ? `Remove ${count} ${labelPlural}` : `Remove ${labelSingular}`,
    icon: 'delete',
    color: colors?.red,
    action: () => {
      const layers = mapLayersRef.current || [];
      const l = layers.find((x) => x.id === layer.id);
      if (!l) return;
      const idsToDelete = count > 1 ? selectedIdsRef.current : new Set([item.id]);
      const oldCollection = [...(l.collection || [])];
      const newCollection = oldCollection.filter((c) => !idsToDelete.has(c.id));
      updateLayerRef.current(layer.id, { collection: newCollection });
      pushHistoryRef.current?.({
        type: `Delete ${labelSingular}`,
        undo: () => updateLayerRef.current(layer.id, { collection: oldCollection }),
        redo: () => updateLayerRef.current(layer.id, { collection: newCollection }),
      });
      selectedIdsRef.current = new Set();
      onSelectRef.current?.(null);
      closeMenu(closeMenuId);
    },
  };
}

// ── Context menu hooks ───────────────────────────────────────────────────

export const useRegionContextMenu = (
  onSelectRef, selectedRegionIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef,
  dirtyRef, pendingRegionFromLandmassRef, pendingSubtractRegionRef,
  buildTimestampMenuSection, openInWorkspace, colors,
) => {
  return useCallback((item, layer, e) => {
    const openMenu = useMenuStore.getState().openRoot;
    const closeMenu = useMenuStore.getState().closeGroup;
    e.preventDefault();
    openMenu('region-context-menu', {
      type: 'custom-menu',
      position: { x: e.clientX, y: e.clientY },
      sections: [
        ...(item.entityId ? [{ bottomBorder: true, options: [
          { label: 'Open', icon: 'open', action: () => openInWorkspace(item.entityId) }
        ]}] : []),
        ...(item.entityId ? [{ bottomBorder: true, options: [
          { label: 'Properties', icon: 'info', action: () => {
            useStateStore.getState().update({ openedId: item.entityId });
            closeMenu('region-context-menu');
          }},
        ]}] : []),
        { bottomBorder: true, options: [
          ...buildGroupSelectSection(item, layer, 'region', onSelectRef, 'region-context-menu'),
          ...((buildTimestampMenuSection(item, layer, 'region-context-menu')[0] || {}).options || []),
        ]},
        { bottomBorder: true, options: [
          { label: 'From Landmass', icon: 'from_landmass', action: () => {
            pendingRegionFromLandmassRef.current = { regionId: item.id, layerId: layer.id };
            dirtyRef.current = true;
            closeMenu('region-context-menu');
          }},
          { label: 'Subtract Region', icon: 'remove', action: () => {
            pendingSubtractRegionRef.current = { regionId: item.id, layerId: layer.id };
            closeMenu('region-context-menu');
          }},
        ]},
        { options: [
          buildDeleteSection(item, layer, selectedRegionIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef, onSelectRef, 'region-context-menu', colors, 'Region', 'Regions'),
        ]},
      ],
    });
  }, [colors, buildTimestampMenuSection, openInWorkspace]);
};


export const useRoadContextMenu = (
  onSelectRef, selectedRoadIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef,
  buildTimestampMenuSection, openInWorkspace, colors,
) => {
  return useCallback((item, layer, e) => {
    const openMenu = useMenuStore.getState().openRoot;
    const closeMenu = useMenuStore.getState().closeGroup;
    e.preventDefault();
    openMenu('road-context-menu', {
      type: 'custom-menu',
      position: { x: e.clientX, y: e.clientY },
      sections: [
        ...(item.entityId ? [{ bottomBorder: true, options: [
          { label: 'Open', icon: 'open', action: () => openInWorkspace(item.entityId) }
        ]}] : []),
        ...(item.entityId ? [{ bottomBorder: true, options: [
          { label: 'Properties', icon: 'info', action: () => {
            useStateStore.getState().update({ openedId: item.entityId });
            closeMenu('road-context-menu');
          }},
        ]}] : []),
        { bottomBorder: true, options: [
          ...buildGroupSelectSection(item, layer, 'road', onSelectRef, 'road-context-menu'),
          ...((buildTimestampMenuSection(item, layer, 'road-context-menu')[0] || {}).options || []),
        ]},
        { options: [
          buildDeleteSection(item, layer, selectedRoadIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef, onSelectRef, 'road-context-menu', colors, 'Road', 'Roads'),
        ]},
      ],
    });
  }, [colors, buildTimestampMenuSection, openInWorkspace]);
};


export const usePinContextMenu = (
  onSelectRef, selectedLocationIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef,
  buildTimestampMenuSection, openInWorkspace, colors,
) => {
  return useCallback((item, layer, e) => {
    const openMenu = useMenuStore.getState().openRoot;
    const closeMenu = useMenuStore.getState().closeGroup;

    const allLayers = mapLayersRef.current || [];
    const otherLocationLayers = allLayers.filter((l) => l.type === 'location' && l.id !== layer.id);

    e.preventDefault();
    const timestampOptions = (buildTimestampMenuSection(item, layer, 'pin-context-menu')[0] || {}).options || [];

    openMenu('pin-context-menu', {
      type: 'custom-menu',
      position: { x: e.clientX, y: e.clientY },
      sections: [
        { bottomBorder: true, options: [
          { label: 'Open', icon: 'open', action: () => openInWorkspace(item.entityId) }
        ]},
        { bottomBorder: true, options: [
          { label: 'Properties', icon: 'info', action: () => {
            useStateStore.getState().update({ openedId: item?.entityId });
            closeMenu('pin-context-menu');
          }},
        ]},
        { bottomBorder: true, options: [
          ...buildGroupSelectSection(item, layer, 'pin', onSelectRef, 'pin-context-menu'),
          ...((otherLocationLayers.length > 0 ? [{
            label: 'Move to Layer', icon: 'right', action: () => {
              closeMenu('pin-context-menu');
              const moveOptions = otherLocationLayers.map((targetLayer) => ({
                label: targetLayer.name || 'Unnamed Layer',
                value: targetLayer.id,
              }));
              openMenu('pin-move-layer-menu', {
                type: 'selection-menu',
                position: { x: e.clientX, y: e.clientY },
                collection: moveOptions,
                onSelect: (selected) => {
                  const targetLayerId = selected.value;
                  const idsToMove = selectedLocationIdsRef.current?.size > 1
                    ? selectedLocationIdsRef.current
                    : new Set([item.id]);

                  const srcLayer = (mapLayersRef.current || []).find((l) => l.id === layer.id);
                  const dstLayer = (mapLayersRef.current || []).find((l) => l.id === targetLayerId);
                  if (!srcLayer || !dstLayer) return;

                  const itemsToMove = (srcLayer.collection || []).filter((c) => idsToMove.has(c.id));
                  if (itemsToMove.length === 0) return;

                  const oldSrcCollection = [...(srcLayer.collection || [])];
                  const oldDstCollection = [...(dstLayer.collection || [])];
                  const newSrcCollection = oldSrcCollection.filter((c) => !idsToMove.has(c.id));
                  const newDstCollection = [...oldDstCollection, ...itemsToMove];

                  updateLayerRef.current(layer.id, { collection: newSrcCollection });
                  updateLayerRef.current(targetLayerId, { collection: newDstCollection });

                  pushHistoryRef.current?.({
                    type: 'Move Pins',
                    undo: () => {
                      updateLayerRef.current(layer.id, { collection: oldSrcCollection });
                      updateLayerRef.current(targetLayerId, { collection: oldDstCollection });
                    },
                    redo: () => {
                      updateLayerRef.current(layer.id, { collection: newSrcCollection });
                      updateLayerRef.current(targetLayerId, { collection: newDstCollection });
                    },
                  });

                  selectedLocationIdsRef.current = new Set();
                  onSelectRef.current?.(null);
                  closeMenu('pin-move-layer-menu');
                },
              });
            },
          }] : [])),
          ...timestampOptions,
        ]},
        { options: [
          buildDeleteSection(item, layer, selectedLocationIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef, onSelectRef, 'pin-context-menu', colors, 'Pin', 'Pins'),
        ]},
      ],
    });
  }, [colors, buildTimestampMenuSection, openInWorkspace]);
};


export const useTextContextMenu = (
  onSelectRef, selectedTextIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef,
  colors,
) => {
  return useCallback((item, layer, e) => {
    const openMenu = useMenuStore.getState().openRoot;
    const closeMenu = useMenuStore.getState().closeGroup;

    const allLayers = mapLayersRef.current || [];
    const otherTextLayers = allLayers.filter((l) => l.type === 'text' && l.id !== layer.id);

    e.preventDefault();

    openMenu('text-context-menu', {
      type: 'custom-menu',
      position: { x: e.clientX, y: e.clientY },
      sections: [
        { bottomBorder: true, options: [
          ...buildGroupSelectSection(item, layer, 'text', onSelectRef, 'text-context-menu'),
          ...((otherTextLayers.length > 0 ? [{
            label: 'Move to Layer', icon: 'right', action: () => {
              closeMenu('text-context-menu');
              const moveOptions = otherTextLayers.map((targetLayer) => ({
                label: targetLayer.name || 'Unnamed Layer',
                value: targetLayer.id,
              }));
              openMenu('text-move-layer-menu', {
                type: 'selection-menu',
                position: { x: e.clientX, y: e.clientY },
                collection: moveOptions,
                onSelect: (selected) => {
                  const targetLayerId = selected.value;
                  const idsToMove = selectedTextIdsRef.current?.size > 1
                    ? selectedTextIdsRef.current
                    : new Set([item.id]);

                  const srcLayer = (mapLayersRef.current || []).find((l) => l.id === layer.id);
                  const dstLayer = (mapLayersRef.current || []).find((l) => l.id === targetLayerId);
                  if (!srcLayer || !dstLayer) return;

                  const itemsToMove = (srcLayer.collection || []).filter((c) => idsToMove.has(c.id));
                  if (itemsToMove.length === 0) return;

                  const oldSrcCollection = [...(srcLayer.collection || [])];
                  const oldDstCollection = [...(dstLayer.collection || [])];
                  const newSrcCollection = oldSrcCollection.filter((c) => !idsToMove.has(c.id));
                  const newDstCollection = [...oldDstCollection, ...itemsToMove];

                  updateLayerRef.current(layer.id, { collection: newSrcCollection });
                  updateLayerRef.current(targetLayerId, { collection: newDstCollection });

                  pushHistoryRef.current?.({
                    type: 'Move Text Items',
                    undo: () => {
                      updateLayerRef.current(layer.id, { collection: oldSrcCollection });
                      updateLayerRef.current(targetLayerId, { collection: oldDstCollection });
                    },
                    redo: () => {
                      updateLayerRef.current(layer.id, { collection: newSrcCollection });
                      updateLayerRef.current(targetLayerId, { collection: newDstCollection });
                    },
                  });

                  selectedTextIdsRef.current = new Set();
                  onSelectRef.current?.(null);
                  closeMenu('text-move-layer-menu');
                },
              });
            },
          }] : [])),
        ]},
        { options: [
          buildDeleteSection(item, layer, selectedTextIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef, onSelectRef, 'text-context-menu', colors, 'Text', 'Items'),
        ]},
      ],
    });
  }, [colors]);
};
