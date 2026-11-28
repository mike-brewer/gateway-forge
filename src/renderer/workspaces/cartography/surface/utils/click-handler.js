/**
 * click-handler.js
 *
 * Extracted from utils.js — handles click and right-click interactions on the
 * PixiJS canvas surface: adding stamps/locations/regions/roads/text, snap-to
 * logic, region/road creation sessions, measure mode, and context menus.
 */

import { useEffect } from "react";
import { useMenuStore } from "../../../../stores/useMenuStore";
import { ID, capitalize } from "../../../../utils/helpers";
import { useEntitiesStore } from "../../../../stores/useEntitiesStore";
import { useRelationsStore } from "../../../../stores/useRelationsStore";
import { createCircleSprite } from "./draw";
import { buildSnapPoints, findSnap, SNAP_PX } from "./snap";

export const useClickHandler = (selectedLayerRef, onClickRef, panRef, zoomRef, dimensionsRef, mapLayersRef, draw, updateLayerRef, controlModeRef, onContextMenuRef, creatingRegionRef, setCreatingRegionRef, pendingRegionEntityRef, creatingRoadRef, setCreatingRoadRef, pendingRoadEntityRef, measureStateRef, setMeasureStateRef, stampGhostRef, brushDownRef, pushHistoryRef, hiddenLayerIdsRef) => useEffect(() => {
    onClickRef.current = ({ worldX, worldY, clientX, clientY }) => {
      const selectedLayer = selectedLayerRef.current;
      const layers = mapLayersRef.current;
      if (!layers) return;

      const mode = controlModeRef?.current ?? 'pan';

      // -- Brush mode: delegate to brush painting handler -----------------
      if (mode === 'brush') {
        brushDownRef?.current?.({ worldX, worldY });
        return;
      }

      // -- Measure mode: place point A, then point B ----------------------
      if (mode === 'measure') {
        const prev = measureStateRef?.current ?? null;
        if (!prev || prev.b !== null) {
          const next = { a: { x: worldX, y: worldY }, b: null };
          if (measureStateRef) measureStateRef.current = next;
          setMeasureStateRef?.current?.(next);
        } else {
          const next = { ...prev, b: { x: worldX, y: worldY } };
          if (measureStateRef) measureStateRef.current = next;
          setMeasureStateRef?.current?.(next);
        }
        return;
      }
      const openMenu = useMenuStore.getState().openRoot;
      const closeMenu = useMenuStore.getState().closeGroup;

      if (mode === 'add') {
        // Helper: snap a click-point to the nearest candidate (if within threshold)
        const snapClick = (wx, wy) => {
          const layers = mapLayersRef.current ?? [];
          const pts = buildSnapPoints(layers, null, hiddenLayerIdsRef?.current);
          const snap = findSnap(pts, wx, wy, SNAP_PX / zoomRef.current);
          return snap ? { x: snap.x, y: snap.y } : { x: wx, y: wy };
        };

        // -- Region layer: first click starts session, subsequent clicks add points --
        if (selectedLayer?.type === 'region') {
          const snapped = snapClick(worldX, worldY);
          if (creatingRegionRef?.current) {
            const newPoints = [...creatingRegionRef.current.points, snapped];
            creatingRegionRef.current = { ...creatingRegionRef.current, points: newPoints };
            setCreatingRegionRef?.current?.({ ...creatingRegionRef.current });
          } else {
            const session = { layerId: selectedLayer.id, points: [snapped] };
            creatingRegionRef.current = session;
            setCreatingRegionRef?.current?.(session);
          }
          return;
        }

        // -- Road layer: first click starts session, subsequent clicks add points --
        if (selectedLayer?.type === 'road') {
          const snapped = snapClick(worldX, worldY);
          if (creatingRoadRef?.current) {
            const newPoints = [...creatingRoadRef.current.points, snapped];
            creatingRoadRef.current = { ...creatingRoadRef.current, points: newPoints };
            setCreatingRoadRef?.current?.({ ...creatingRoadRef.current });
          } else {
            const session = { layerId: selectedLayer.id, points: [snapped] };
            creatingRoadRef.current = session;
            setCreatingRoadRef?.current?.(session);
          }
          return;
        }

        // -- Stamp layer: place stamp at click location -------------------
        if (selectedLayer?.type === 'stamp') {
          const stampMode = selectedLayer.stampMode || 'single';

          if (stampMode === 'area') {
            const imageCollection = selectedLayer.imageCollection || [];
            if (imageCollection.length === 0) return;

            const baseSize = selectedLayer.stampSize ?? 100;
            const baseOpacity = selectedLayer.stampOpacity ?? 1;
            const stampGroup = selectedLayer.stampGroup || undefined;

            const ghostLayout = stampGhostRef?.current?._areaLayout;
            if (!ghostLayout || ghostLayout.length === 0) return;

            const newStamps = [];
            for (const item of ghostLayout) {
              const sx = worldX + item.offsetX;
              const sy = worldY + item.offsetY;
              const stampSize = Math.max(1, baseSize * item.sizeMultiplier);

              newStamps.push({
                id: `stamp-${ID()}`,
                x: sx,
                y: sy,
                size: stampSize,
                opacity: baseOpacity,
                rotation: 0,
                imagePath: item.imagePath,
                ...(stampGroup ? { group: stampGroup } : {}),
              });
            }
            const oldCollection = [...(selectedLayer?.collection || [])];
            const newCollection = [...oldCollection, ...newStamps];
            updateLayerRef.current(selectedLayer.id, { collection: newCollection });
            pushHistoryRef?.current?.({
              type: 'Add Stamps',
              undo: () => updateLayerRef.current(selectedLayer.id, { collection: oldCollection }),
              redo: () => updateLayerRef.current(selectedLayer.id, { collection: newCollection }),
            });
            stampGhostRef?.current?._rerollLayout?.();
            return;
          }

          // Single mode: place single stamp at click
          const singleCollection = selectedLayer.imageCollection || [];
          const currentImage = selectedLayer.imagePath;
          if (!currentImage && singleCollection.length === 0) return;
          const stampImage = currentImage || singleCollection[0];
          const singleGroup = selectedLayer.stampGroup || undefined;
          const newStamp = {
            id: `stamp-${ID()}`,
            x: worldX,
            y: worldY,
            size: selectedLayer.stampSize ?? 100,
            opacity: selectedLayer.stampOpacity ?? 1,
            rotation: 0,
            imagePath: stampImage,
            ...(singleGroup ? { group: singleGroup } : {}),
          };
          const oldStampCollection = [...(selectedLayer?.collection || [])];
          const newCollection = [...oldStampCollection, newStamp];

          const layerPatch = { collection: newCollection };
          if (selectedLayer.stampRandomCycle && singleCollection.length > 1) {
            const otherImages = singleCollection.filter((p) => p !== stampImage);
            layerPatch.imagePath = otherImages.length > 0
              ? otherImages[Math.floor(Math.random() * otherImages.length)]
              : singleCollection[Math.floor(Math.random() * singleCollection.length)];
          }

          updateLayerRef.current(selectedLayer.id, layerPatch);
          pushHistoryRef?.current?.({
            type: 'Add Stamp',
            undo: () => updateLayerRef.current(selectedLayer.id, { collection: oldStampCollection, imagePath: stampImage }),
            redo: () => updateLayerRef.current(selectedLayer.id, layerPatch),
          });
          return;
        }

        // -- Text layer: place text annotation at click -------------------
        if (selectedLayer?.type === 'text') {
          const textGroup = selectedLayer.textGroup || undefined;
          const newItem = {
            id: `text-${ID()}`,
            text: 'New Text',
            x: worldX,
            y: worldY,
            fontSize: selectedLayer.defaultFontSize ?? 16,
            fontFamily: selectedLayer.defaultFontFamily || 'sans-serif',
            fontWeight: selectedLayer.defaultFontWeight || 'normal',
            color: selectedLayer.defaultTextColor || '#ffffff',
            rotation: selectedLayer.defaultRotation ?? 0,
            ...(selectedLayer.defaultTextAlign ? { textAlign: selectedLayer.defaultTextAlign } : {}),
            ...(selectedLayer.defaultWidth ? { width: selectedLayer.defaultWidth } : {}),
            ...(textGroup ? { group: textGroup } : {}),
          };
          const oldCollection = [...(selectedLayer.collection || [])];
          const newCollection = [...oldCollection, newItem];
          updateLayerRef.current(selectedLayer.id, { collection: newCollection });
          pushHistoryRef?.current?.({
            type: 'Add Text',
            undo: () => updateLayerRef.current(selectedLayer.id, { collection: oldCollection }),
            redo: () => updateLayerRef.current(selectedLayer.id, { collection: newCollection }),
          });
          return;
        }

        // -- Add mode: place new items ------------------------------------
        const ring = createCircleSprite(10, { stroke: 0xff0000, strokeWidth: 2 });
        ring.position.set(worldX, worldY);
        ring.scale.set(1 / zoomRef.current);
        draw.add(ring);
        const snappedLoc = snapClick(worldX, worldY);

        const options = [];
        if (selectedLayer?.type === 'location') {
          options?.push({ label: 'Add Location', icon: 'add_location', icon2: 'right', action: () => {
            let newEntity = {
                id: ID(),
                type: 'location',
                name: 'Unknown Location'
            };
            useEntitiesStore.getState().create(newEntity);
            if (selectedLayer.containedByEntityId) {
                useRelationsStore.getState().create({ type: 'contains', source: selectedLayer.containedByEntityId, target: newEntity.id });
            }
            const locationGroup = selectedLayer.locationGroup || undefined;
            const oldLocCollection = [...(selectedLayer?.collection || [])];
            let newCollection = [
              ...oldLocCollection,
              { 
                id: `location-${ID()}`,
                entityId: newEntity.id,
                x: snappedLoc.x,
                y: snappedLoc.y,
                format: 'pin',
                ...(locationGroup ? { group: locationGroup } : {}),
              }
            ];
            updateLayerRef.current(selectedLayer.id, { collection: newCollection });
            pushHistoryRef?.current?.({
              type: 'Add Location',
              undo: () => updateLayerRef.current(selectedLayer.id, { collection: oldLocCollection }),
              redo: () => updateLayerRef.current(selectedLayer.id, { collection: newCollection }),
            });
            closeMenu('cartography-add-menu');
            draw.remove(ring);
            ring.destroy();
          }, action2: () => {
            closeMenu('cartography-add-menu');
            draw.remove(ring);
            ring.destroy();
            openMenu('create-pin-menu', {
              type: 'entity-create',
              noCalendar: true,
              position: { x: clientX, y: clientY },
              onCreateEntity: (newEntity) => {
                if (selectedLayer.containedByEntityId) {
                    useRelationsStore.getState().create({ type: 'contains', source: selectedLayer.containedByEntityId, target: newEntity.id });
                }
                const oldLocCollection2 = [...(selectedLayer?.collection || [])];
                const locationGroup2 = selectedLayer.locationGroup || undefined;
                let newCollection = [
                  ...oldLocCollection2,
                  { 
                    id: `location-${ID()}`,
                    entityId: newEntity.id,
                    x: snappedLoc.x,
                    y: snappedLoc.y,
                    format: 'pin',
                    ...(locationGroup2 ? { group: locationGroup2 } : {}),
                  }
                ];
                updateLayerRef.current(selectedLayer.id, { collection: newCollection });
                pushHistoryRef?.current?.({
                  type: 'Add Location',
                  undo: () => updateLayerRef.current(selectedLayer.id, { collection: oldLocCollection2 }),
                  redo: () => updateLayerRef.current(selectedLayer.id, { collection: newCollection }),
                });
              }
            })
          }});
        }
        openMenu('cartography-add-menu', {
          type: 'custom-menu',
          position: { x: clientX, y: clientY },
          sections: [
            { options: [
              ...options,
              { label: 'Select', icon: 'search', action: () => {
                closeMenu('cartography-add-menu');
                draw.remove(ring);
                ring.destroy();

                openMenu('select-pin-menu', {
                  type: 'select-entity-menu',
                  position: { x: clientX, y: clientY },
                  onSelectEntity: (entity) => {
                    if (selectedLayer.containedByEntityId) {
                        useRelationsStore.getState().create({ type: 'contains', source: selectedLayer.containedByEntityId, target: entity.id });
                    }
                    const oldSelCollection = [...(selectedLayer?.collection || [])];
                    const locationGroup3 = selectedLayer.locationGroup || undefined;
                    let newCollection = [
                      ...oldSelCollection,
                      { 
                        id: `location-${ID()}`,
                        entityId: entity.id,
                        x: snappedLoc.x,
                        y: snappedLoc.y,
                        format: 'pin',
                        ...(locationGroup3 ? { group: locationGroup3 } : {}),
                      }
                    ];
                    updateLayerRef.current(selectedLayer.id, { collection: newCollection });
                    pushHistoryRef?.current?.({
                      type: 'Add Location',
                      undo: () => updateLayerRef.current(selectedLayer.id, { collection: oldSelCollection }),
                      redo: () => updateLayerRef.current(selectedLayer.id, { collection: newCollection }),
                    });
                  }
                })
              } }
            ]}
          ],
          onClose: () => {
              draw.remove(ring);
              ring.destroy();
          }
        })
      };
    };

    // -- Context menu handler (right-click on canvas) -----------------------
    if (onContextMenuRef) onContextMenuRef.current = ({ worldX, worldY, clientX, clientY }) => {
      const selectedLayer = selectedLayerRef.current;
      const layers = mapLayersRef.current;
      if (!layers) return;

      const openMenu = useMenuStore.getState().openRoot;
      const closeMenu = useMenuStore.getState().closeGroup;

      // -- While drawing a region: show finish/undo/cancel --------------
      if (creatingRegionRef?.current) {
        const { layerId, points } = creatingRegionRef.current;
        const canFinish = (points?.length || 0) >= 3;
        openMenu('cartography-context-menu', {
          type: 'custom-menu',
          position: { x: clientX, y: clientY },
          sections: [{ options: [
            ...(canFinish ? [{ label: 'Finish Region', icon: 'check', action: () => {
              const pendingEnt = pendingRegionEntityRef?.current;
              let regionEntityId;
              if (pendingEnt) {
                regionEntityId = pendingEnt.id;
                pendingRegionEntityRef.current = null;
              } else {
                const regionLayerDef = mapLayersRef.current?.find((l) => l.id === layerId);
                const defaultType = regionLayerDef?.defaultType || 'region';
                const defaultSubtype = regionLayerDef?.defaultSubtype || undefined;
                const typeName = capitalize(defaultType);
                const subtypeName = defaultSubtype ? capitalize(defaultSubtype) : '';
                const entityName = subtypeName ? `Unknown ${subtypeName}` : `Unknown ${typeName}`;
                const newEntity = {
                  id: ID(),
                  name: entityName,
                  type: defaultType,
                  ...(defaultSubtype ? { subtype: defaultSubtype } : {}),
                };
                useEntitiesStore.getState().create(newEntity);
                regionEntityId = newEntity.id;
              }
              const regionLayerForRelation = mapLayersRef.current?.find((l) => l.id === layerId);
              if (regionLayerForRelation?.containedByEntityId) {
                  useRelationsStore.getState().create({ type: 'contains', source: regionLayerForRelation.containedByEntityId, target: regionEntityId });
              }
              const anchorX = points.reduce((s, p) => s + p.x, 0) / points.length;
              const anchorY = points.reduce((s, p) => s + p.y, 0) / points.length;
              const regionLayer = mapLayersRef.current?.find((l) => l.id === layerId);
              const regionGroup = regionLayer?.regionGroup || undefined;
              const defaultOpacity = regionLayer?.defaultOpacity ?? 0.5;
              const defaultBgColor = regionLayer?.defaultBgColor || undefined;
              const defaultBorderColor = regionLayer?.defaultBorderColor || undefined;
              const defaultBorderWidth = regionLayer?.defaultBorderWidth ?? undefined;
              const defaultBorderStyle = regionLayer?.defaultBorderStyle || undefined;
              const newItem = {
                id: `region-${ID()}`,
                entityId: regionEntityId,
                x: anchorX,
                y: anchorY,
                opacity: defaultOpacity,
                points: points.map((p) => ({ x: p.x - anchorX, y: p.y - anchorY })),
                ...(regionGroup ? { group: regionGroup } : {}),
                ...(defaultBgColor ? { bgColor: defaultBgColor } : {}),
                ...(defaultBorderColor ? { borderColor: defaultBorderColor } : {}),
                ...(defaultBorderWidth != null ? { borderWidth: defaultBorderWidth } : {}),
                ...(defaultBorderStyle ? { borderStyle: defaultBorderStyle } : {}),
              };
              const layer = mapLayersRef.current?.find((l) => l.id === layerId);
              const oldRegCollection = [...(layer?.collection || [])];
              const newCollection = [...oldRegCollection, newItem];
              updateLayerRef.current(layerId, { collection: newCollection });
              pushHistoryRef?.current?.({
                type: 'Create Region',
                undo: () => updateLayerRef.current(layerId, { collection: oldRegCollection }),
                redo: () => updateLayerRef.current(layerId, { collection: newCollection }),
              });
              creatingRegionRef.current = null;
              setCreatingRegionRef?.current?.(null);
              closeMenu('cartography-context-menu');
            }}] : []),
            { label: 'Undo Last Point', icon: 'undo', action: () => {
              if ((points?.length || 0) <= 1) {
                creatingRegionRef.current = null;
                setCreatingRegionRef?.current?.(null);
              } else {
                const newPoints = points.slice(0, -1);
                creatingRegionRef.current = { ...creatingRegionRef.current, points: newPoints };
                setCreatingRegionRef?.current?.({ ...creatingRegionRef.current });
              }
              closeMenu('cartography-context-menu');
            }},
            { label: 'Cancel Region', icon: 'close', action: () => {
              creatingRegionRef.current = null;
              setCreatingRegionRef?.current?.(null);
              closeMenu('cartography-context-menu');
            }},
          ]}]
        });
        return;
      }

      // -- While drawing a road: show finish/undo/cancel -------------
      if (creatingRoadRef?.current) {
        const { layerId, points } = creatingRoadRef.current;
        const canFinish = (points?.length || 0) >= 2;

        openMenu('cartography-context-menu', {
          type: 'custom-menu',
          position: { x: clientX, y: clientY },
          sections: [{ options: [
            ...(canFinish ? [{ label: 'Finish Road', icon: 'check', action: () => {
              const pendingEnt = pendingRoadEntityRef?.current;
              let roadEntityId;
              if (pendingEnt) {
                roadEntityId = pendingEnt.id;
                pendingRoadEntityRef.current = null;
              } else {
                const roadLayerDef = mapLayersRef.current?.find((l) => l.id === layerId);
                const defaultType = roadLayerDef?.defaultType || 'road';
                const defaultSubtype = roadLayerDef?.defaultSubtype || undefined;
                const typeName = capitalize(defaultType);
                const subtypeName = defaultSubtype ? capitalize(defaultSubtype) : '';
                const entityName = subtypeName ? `Unknown ${subtypeName}` : `Unknown ${typeName}`;
                const newEntity = {
                  id: ID(),
                  name: entityName,
                  type: defaultType,
                  ...(defaultSubtype ? { subtype: defaultSubtype } : {}),
                };
                useEntitiesStore.getState().create(newEntity);
                roadEntityId = newEntity.id;
              }
              const roadLayerForRelation = mapLayersRef.current?.find((l) => l.id === layerId);
              if (roadLayerForRelation?.containedByEntityId) {
                  useRelationsStore.getState().create({ type: 'contains', source: roadLayerForRelation.containedByEntityId, target: roadEntityId });
              }
              const anchorX = points.reduce((s, p) => s + p.x, 0) / points.length;
              const anchorY = points.reduce((s, p) => s + p.y, 0) / points.length;
              const roadLayer = mapLayersRef.current?.find((l) => l.id === layerId);
              const roadGroup = roadLayer?.roadGroup || undefined;
              const defaultWidth = roadLayer?.defaultWidth || 3;
              const defaultOpacity = roadLayer?.defaultOpacity ?? 1;
              const defaultColor = roadLayer?.defaultColor || undefined;
              const defaultDashArray = roadLayer?.defaultDashArray || undefined;
              const newItem = {
                id: `road-${ID()}`,
                entityId: roadEntityId,
                x: anchorX,
                y: anchorY,
                width: defaultWidth,
                opacity: defaultOpacity,
                points: points.map((p) => ({ x: p.x - anchorX, y: p.y - anchorY })),
                ...(roadGroup ? { group: roadGroup } : {}),
                ...(defaultColor ? { color: defaultColor } : {}),
                ...(defaultDashArray ? { dashArray: defaultDashArray } : {}),
              };
              const layer = mapLayersRef.current?.find((l) => l.id === layerId);
              const oldRoadCollection = [...(layer?.collection || [])];
              const newCollection = [...oldRoadCollection, newItem];
              updateLayerRef.current(layerId, { collection: newCollection });
              pushHistoryRef?.current?.({
                type: 'Create Road',
                undo: () => updateLayerRef.current(layerId, { collection: oldRoadCollection }),
                redo: () => updateLayerRef.current(layerId, { collection: newCollection }),
              });
              creatingRoadRef.current = null;
              setCreatingRoadRef?.current?.(null);
              closeMenu('cartography-context-menu');
            }}] : []),
            { label: 'Undo Last Point', icon: 'undo', action: () => {
              if ((points?.length || 0) <= 1) {
                creatingRoadRef.current = null;
                setCreatingRoadRef?.current?.(null);
              } else {
                const newPoints = points.slice(0, -1);
                creatingRoadRef.current = { ...creatingRoadRef.current, points: newPoints };
                setCreatingRoadRef?.current?.({ ...creatingRoadRef.current });
              }
              closeMenu('cartography-context-menu');
            }},
            { label: 'Cancel Road', icon: 'close', action: () => {
              creatingRoadRef.current = null;
              setCreatingRoadRef?.current?.(null);
              closeMenu('cartography-context-menu');
            }},
          ]}]
        });
        return;
      }

      if (selectedLayer?.type === 'region') {
        openMenu('cartography-context-menu', {
          type: 'custom-menu',
          position: { x: clientX, y: clientY },
          sections: [{ options: [
            { label: 'Draw New Region', icon: 'add_region', action: () => {
              pendingRegionEntityRef.current = null;
              const layers = mapLayersRef.current ?? [];
              const snap = findSnap(buildSnapPoints(layers, null, hiddenLayerIdsRef?.current), worldX, worldY, SNAP_PX / zoomRef.current);
              const startPt = snap ?? { x: worldX, y: worldY };
              creatingRegionRef.current = { layerId: selectedLayer.id, points: [startPt] };
              setCreatingRegionRef?.current?.({ ...creatingRegionRef.current });
              closeMenu('cartography-context-menu');
            }},
            { label: 'Select Entity for Region', icon: 'search', action: () => {
              closeMenu('cartography-context-menu');
              openMenu('region-entity-select', {
                type: 'select-entity-menu',
                position: { x: clientX, y: clientY },
                onSelectEntity: (entity) => {
                  const layers = mapLayersRef.current ?? [];
                  const snap = findSnap(buildSnapPoints(layers, null, hiddenLayerIdsRef?.current), worldX, worldY, SNAP_PX / zoomRef.current);
                  const startPt = snap ?? { x: worldX, y: worldY };
                  pendingRegionEntityRef.current = entity;
                  creatingRegionRef.current = { layerId: selectedLayer.id, points: [startPt] };
                  setCreatingRegionRef?.current?.({ ...creatingRegionRef.current });
                },
              });
            }},
          ]}],
        });
        return;
      }

      if (selectedLayer?.type === 'road') {
        openMenu('cartography-context-menu', {
          type: 'custom-menu',
          position: { x: clientX, y: clientY },
          sections: [{ options: [
            { label: 'Draw New Road', icon: 'add_path', action: () => {
              pendingRoadEntityRef.current = null;
              const layers = mapLayersRef.current ?? [];
              const snap = findSnap(buildSnapPoints(layers, null, hiddenLayerIdsRef?.current), worldX, worldY, SNAP_PX / zoomRef.current);
              const startPt = snap ?? { x: worldX, y: worldY };
              creatingRoadRef.current = { layerId: selectedLayer.id, points: [startPt] };
              setCreatingRoadRef?.current?.({ ...creatingRoadRef.current });
              closeMenu('cartography-context-menu');
            }},
            { label: 'Select Entity for Road', icon: 'search', action: () => {
              closeMenu('cartography-context-menu');
              openMenu('road-entity-select', {
                type: 'select-entity-menu',
                position: { x: clientX, y: clientY },
                onSelectEntity: (entity) => {                  const layers = mapLayersRef.current ?? [];
                  const snap = findSnap(buildSnapPoints(layers, null, hiddenLayerIdsRef?.current), worldX, worldY, SNAP_PX / zoomRef.current);
                  const startPt = snap ?? { x: worldX, y: worldY };                  pendingRoadEntityRef.current = entity;
                  creatingRoadRef.current = { layerId: selectedLayer.id, points: [startPt] };
                  setCreatingRoadRef?.current?.({ ...creatingRoadRef.current });
                },
              });
            }},
          ]}],
        });
        return;
      }

      if (selectedLayer?.type !== 'location') return;

      const mode = controlModeRef?.current ?? 'pan';

      // -- Add mode: instantly create entity with layer defaults ------
      if (mode === 'add') {
        const defaultType = selectedLayer.defaultType || 'location';
        const defaultSubtype = selectedLayer.defaultSubtype || undefined;
        const defaultFormat = selectedLayer.defaultFormat || 'pin';
        const locationGroup = selectedLayer.locationGroup || undefined;
        const defaultSize = selectedLayer.defaultSize || undefined;
        const defaultIconSize = selectedLayer.defaultIconSize || undefined;
        const defaultBgColor = selectedLayer.defaultBgColor || undefined;
        const defaultIconColor = selectedLayer.defaultIconColor || undefined;
        const defaultIconFilled = selectedLayer.defaultIconFilled || undefined;

        const typeName = capitalize(defaultType);
        const subtypeName = defaultSubtype ? capitalize(defaultSubtype) : '';
        const entityName = subtypeName ? `Unknown ${subtypeName}` : `Unknown ${typeName}`;

        let newEntity = {
          id: ID(),
          type: defaultType,
          name: entityName,
          ...(defaultSubtype ? { subtype: defaultSubtype } : {}),
        };
        useEntitiesStore.getState().create(newEntity);
        if (selectedLayer.containedByEntityId) {
            useRelationsStore.getState().create({ type: 'contains', source: selectedLayer.containedByEntityId, target: newEntity.id });
        }

        const oldCtxCollection = [...(selectedLayer?.collection || [])];
        const newCtxCollection = [
          ...oldCtxCollection,
          {
            id: `location-${ID()}`,
            entityId: newEntity.id,
            x: worldX,
            y: worldY,
            format: defaultFormat,
            ...(locationGroup ? { group: locationGroup } : {}),
            ...(defaultSize ? { size: defaultSize } : {}),
            ...(defaultIconSize ? { iconSize: defaultIconSize } : {}),
            ...(defaultBgColor ? { bgColor: defaultBgColor } : {}),
            ...(defaultIconColor ? { iconColor: defaultIconColor } : {}),
            ...(defaultIconFilled ? { iconFilled: defaultIconFilled } : {}),
          }
        ];
        updateLayerRef.current(selectedLayer.id, { collection: newCtxCollection });
        pushHistoryRef?.current?.({
          type: 'Add Location',
          undo: () => {
            updateLayerRef.current(selectedLayer.id, { collection: oldCtxCollection });
            useEntitiesStore.getState().delete(newEntity.id);
          },
          redo: () => {
            useEntitiesStore.getState().create(newEntity);
            updateLayerRef.current(selectedLayer.id, { collection: newCtxCollection });
          },
        });
        return;
      }

      // -- Non-add mode: show context menu ----------------------------
      const ring = createCircleSprite(10, { stroke: 0xff0000, strokeWidth: 2 });
      ring.position.set(worldX, worldY);
      ring.scale.set(1 / zoomRef.current);
      draw.add(ring);

      openMenu('cartography-context-menu', {
        type: 'custom-menu',
        position: { x: clientX, y: clientY },
        sections: [{ options: [
          { label: 'Add Location', icon: 'add_location', action: () => {
            let newEntity = { id: ID(), type: 'location', name: 'Unknown Location' };
            useEntitiesStore.getState().create(newEntity);
            if (selectedLayer.containedByEntityId) {
                useRelationsStore.getState().create({ type: 'contains', source: selectedLayer.containedByEntityId, target: newEntity.id });
            }
            const oldCtxCollection = [...(selectedLayer?.collection || [])];
            const newCtxCollection = [
                ...oldCtxCollection,
                { id: `location-${ID()}`, entityId: newEntity.id, x: worldX, y: worldY, format: 'pin' }
            ];
            updateLayerRef.current(selectedLayer.id, { collection: newCtxCollection });
            pushHistoryRef?.current?.({
              type: 'Add Location',
              undo: () => updateLayerRef.current(selectedLayer.id, { collection: oldCtxCollection }),
              redo: () => updateLayerRef.current(selectedLayer.id, { collection: newCtxCollection }),
            });
            closeMenu('cartography-context-menu');
          }},
          { label: 'Select Entity', icon: 'search', action: () => {
            closeMenu('cartography-context-menu');
            openMenu('select-pin-menu', {
              type: 'select-entity-menu',
              position: { x: clientX, y: clientY },
              onSelectEntity: (entity) => {
                if (selectedLayer.containedByEntityId) {
                    useRelationsStore.getState().create({ type: 'contains', source: selectedLayer.containedByEntityId, target: entity.id });
                }
                const oldCtxCollection2 = [...(selectedLayer?.collection || [])];
                const newCtxCollection2 = [
                    ...oldCtxCollection2,
                    { id: `location-${ID()}`, entityId: entity.id, x: worldX, y: worldY, format: 'pin' }
                ];
                updateLayerRef.current(selectedLayer.id, { collection: newCtxCollection2 });
                pushHistoryRef?.current?.({
                  type: 'Add Location',
                  undo: () => updateLayerRef.current(selectedLayer.id, { collection: oldCtxCollection2 }),
                  redo: () => updateLayerRef.current(selectedLayer.id, { collection: newCtxCollection2 }),
                });
              }
            });
          }},
        ]}],
        onClose: () => {
          draw.remove(ring);
          ring.destroy();
        }
      });
    };
}, [onClickRef, onContextMenuRef, creatingRegionRef, setCreatingRegionRef, panRef, zoomRef, dimensionsRef, mapLayersRef, draw, updateLayerRef, controlModeRef, creatingRoadRef, setCreatingRoadRef, measureStateRef, setMeasureStateRef, stampGhostRef, brushDownRef, pushHistoryRef]);
