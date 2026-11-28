// src/renderer/workspaces/cartography/surface/MapOverlay.jsx
//
// HTML / SVG overlay sitting on top of the PixiJS tile canvas.
// Locations are pure HTML/CSS divs.  Regions and paths use an SVG layer.
// The overlay's world-container transform is synced from panRef / zoomRef
// via direct DOM mutation (rAF) — no React state in the hot path — so the
// overlay tracks the PixiJS camera with zero-frame lag.

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { useStateStore } from "../../../stores/useStateStore";
import { hexToCSS, pointsToSmoothPath } from "./utils/draw";
import ICON from "../../../utils/json/icons.json";
import { useColorManagement, useGetEntityColor } from "../../../utils/hooks/useColorManagement";
import { buildSnapPoints, findSnap, SNAP_PX } from "./utils/snap";
import { resolveTimestampedItem } from "./utils/timestamps";
import { motion } from 'motion/react';


// ── CSS pin shapes ───────────────────────────────────────────────────────

const PIN_SIZE = 25;

const ICON_STYLE = (iconColor, size) => ({
  fontSize: PIN_SIZE * 0.65 * (size || 1),
  fontWeight: 500,
  color: iconColor || '#fff',
  lineHeight: 1,
  userSelect: 'none',
  pointerEvents: 'none',
});

const PinMarker = ({ color, icon, iconColor, size, iconSize, filled }) => (
  <div style={{
    width: PIN_SIZE * (size || 1),
    height: PIN_SIZE * (size || 1),
    background: color,
    border: '2px solid #fff',
    boxShadow: '0 0 0 2px #000',
    boxSizing: 'border-box',
    borderRadius: '50% 50% 0 50%',
    transform: 'rotate(45deg)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  }}>
    <span className={`material-symbols-rounded ${filled ? 'filled-icon' : 'unfilled-icon'}`} style={{ ...ICON_STYLE(iconColor, iconSize), transform: 'rotate(-45deg)' }}>{icon}</span>
  </div>
);

const CircleMarker = ({ color, icon, iconColor, size, iconSize, filled }) => (
  <div style={{
    width: PIN_SIZE * (size || 1),
    height: PIN_SIZE * (size || 1),
    borderRadius: '50%',
    background: color,
    border: '2px solid #fff',
    boxShadow: '0 0 0 2px #000',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  }}>
    <span className={`material-symbols-rounded ${filled ? 'filled-icon' : 'unfilled-icon'}`} style={ICON_STYLE(iconColor, iconSize)}>{icon}</span>
  </div>
);

const SquareMarker = ({ color, icon, iconColor, size, iconSize, filled }) => (
  <div style={{
    width: PIN_SIZE * (size || 1),
    height: PIN_SIZE * (size || 1),
    background: color,
    border: '2px solid #fff',
    boxShadow: '0 0 0 2px #000',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  }}>
    <span className={`material-symbols-rounded ${filled ? 'filled-icon' : 'unfilled-icon'}`} style={ICON_STYLE(iconColor, iconSize)}>{icon}</span>
  </div>
);

const DiamondMarker = ({ color, icon, iconColor, size, iconSize, filled }) => (
  <div style={{
    width:  PIN_SIZE * (size || 1),
    height: PIN_SIZE * (size || 1),
    background: color,
    border: '2px solid #fff',
    boxShadow: '0 0 0 2px #000',
    boxSizing: 'border-box',
    transform: 'rotate(45deg)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  }}>
    <span className={`material-symbols-rounded ${filled ? 'filled-icon' : 'unfilled-icon'}`} style={{ ...ICON_STYLE(iconColor, iconSize), transform: 'rotate(-45deg)' }}>{icon}</span>
  </div>
);

const SHAPES = {
  pin: PinMarker,
  circle: CircleMarker,
  square: SquareMarker,
  diamond: DiamondMarker,
};

// translate() anchors the shape's "point" at (left,top).
// transformOrigin keeps that point fixed when counter-scaling.
const PIN_ANCHORS = {
  pin:     { translate: '-50%, -120.7%', origin: '50% 120.7%' },  // tip of rotated diamond
  circle:  { translate: '-50%, -50%',  origin: '50% 50%'  },
  square:  { translate: '-50%, -50%',  origin: '50% 50%'  },
  diamond: { translate: '-50%, -50%',  origin: '50% 50%'  },
};


// ── LocationPin ──────────────────────────────────────────────────────────

const LocationPin = memo(({
  item, layer, zoomRef, controlMode, colors,
  hoveredId, setHoveredId,
  selectedId, selectedLocationIds, onSelect, onDragEnd, onContextMenu,
  showLabel, fontFamily, mapLayersRef, hiddenLayerIds,
  pushHistory, index
}) => {
  const entity = useEntitiesStore((s) => s.byId[item.entityId]);
  const format = item.format || 'pin';
  const anchor = PIN_ANCHORS[format] || PIN_ANCHORS.circle;
  const isHovered = hoveredId === item.id;
  const isSelected = selectedId === item.id || selectedLocationIds?.has?.(item.id);
  const ShapeComponent = SHAPES[format] || SHAPES.circle;
  const icon = ICON[entity?.subtype] || ICON[entity?.type] || ICON['location'];
  const getEntityColor = useGetEntityColor(colors);
  const color = getEntityColor(entity) || '#3498db';
  const [iconColor, setIconColor] = useState(item?.iconColor || '#fff');
  const [bgColor, setBgColor] = useState(item?.bgColor || color);


  useColorManagement(colors, item?.iconColor, setIconColor);
  useColorManagement(colors, item?.bgColor || color, setBgColor);

  // ── drag state (refs to avoid re-renders while dragging) ────────────
  const dragRef = useRef(null);

  const onPointerDown = useCallback((e) => {
    if (controlMode !== 'select') return;
    if (e.button === 2) return; // ignore right-click
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: item.x,
      startY: item.y,
      moved: false,
      peers: null,
    };
    // If multi-selected, collect peer pin elements for live multi-drag
    if (selectedLocationIds?.size > 1 && selectedLocationIds.has(item.id)) {
      const container = e.currentTarget.parentElement;
      if (container) {
        const peers = [];
        const pinEls = container.querySelectorAll('[data-pin-id]');
        for (const el of pinEls) {
          const pid = el.dataset.pinId;
          if (pid === item.id || !selectedLocationIds.has(pid)) continue;
          peers.push({
            el,
            startLeft: parseFloat(el.style.left) || 0,
            startTop: parseFloat(el.style.top) || 0,
          });
        }
        dragRef.current.peers = peers;
      }
    }
  }, [controlMode, item.x, item.y, item.id, selectedLocationIds]);

  const onPointerMove = useCallback((e) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startClientX;
    const dy = e.clientY - dragRef.current.startClientY;
    const zoom = zoomRef.current;
    const worldDx = dx / zoom;
    const worldDy = dy / zoom;
    if (Math.abs(dx) >= 4 || Math.abs(dy) >= 4) dragRef.current.moved = true;
    if (dragRef.current.moved) {
      const rawX = dragRef.current.startX + worldDx;
      const rawY = dragRef.current.startY + worldDy;
      // Live snap — pin sticks to snap candidates while dragging
      const snapPts = buildSnapPoints(mapLayersRef?.current || [], item.id, hiddenLayerIds);
      const snapped  = findSnap(snapPts, rawX, rawY, SNAP_PX / zoom);
      const finalX = snapped ? snapped.x : rawX;
      const finalY = snapped ? snapped.y : rawY;
      // Cache the committed position so onPointerUp doesn't recalculate
      dragRef.current.currentX = finalX;
      dragRef.current.currentY = finalY;
      const el = e.currentTarget;
      // Set world-space position directly (container handles screen transform)
      el.style.left = `${finalX}px`;
      el.style.top  = `${finalY}px`;
      // Move peer pins by the same world-space delta
      if (dragRef.current.peers) {
        const wdx = dx / zoom;
        const wdy = dy / zoom;
        for (const peer of dragRef.current.peers) {
          peer.el.style.left = `${peer.startLeft + wdx}px`;
          peer.el.style.top = `${peer.startTop + wdy}px`;
        }
      }
    }
  }, [zoomRef, item.id, mapLayersRef]);

  const onPointerUp = useCallback((e) => {
    if (!dragRef.current) return;
    if (e.button === 2) { dragRef.current = null; return; } // ignore right-click
    e.currentTarget.releasePointerCapture(e.pointerId);
    if (dragRef.current.moved) {
      // Use the already-snapped position computed live in onPointerMove
      const finalX = dragRef.current.currentX ?? dragRef.current.startX;
      const finalY = dragRef.current.currentY ?? dragRef.current.startY;
      onDragEnd(item.id, layer.id, finalX, finalY);
    } else {
      onSelect(item, layer.id, e);
    }
    dragRef.current = null;
  }, [item, layer, onDragEnd, onSelect]);

  const showName = showLabel || isHovered || isSelected;

  return <motion.div
      data-pin-id={item.id}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15, delay: index * 0.02 }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerEnter={() => controlMode === 'select' && setHoveredId(item.id)}
      onPointerLeave={() => setHoveredId((prev) => prev === item.id ? null : prev)}
      onContextMenu={controlMode === 'select' ? (e) => { e.preventDefault(); e.stopPropagation(); onContextMenu?.(item, layer, e); } : undefined}
      style={{
        position: 'absolute',
        left: item.x,
        top: item.y,
        transform: `translate(${anchor.translate}) scale(var(--inv-z))`,
        transformOrigin: anchor.origin,
        pointerEvents: controlMode === 'select' ? 'auto' : 'none',
        cursor: controlMode === 'select' ? 'pointer' : undefined,
        zIndex: isHovered || isSelected ? 10 : 1,
        ...(isSelected ? { outline: '2px solid white', outlineOffset: 2, borderRadius: 4 } : {}),
      }}>
      {/* Label — absolutely positioned so it never shifts the pin */}
      {(layer?.showLabels || showName) && entity?.name && 
        <div style={{
          position: 'absolute',
          bottom: '100%',
          left: '50%',
          transform: 'translateX(-50%)',
          marginBottom: 2,
          whiteSpace: 'nowrap',
          fontSize: 16,
          fontFamily: fontFamily || 'sans-serif',
          fontWeight: 600,
          color: '#000',
          userSelect: 'none',
          pointerEvents: 'none',
          background: '#ffffffaa',
          height: 20, padding: '0px 5px', borderRadius: 4,
        }}>
          {entity.name}
      </div>}
      <ShapeComponent 
        color={bgColor} 
        icon={icon} 
        iconColor={iconColor} 
        size={item?.size} 
        iconSize={item?.iconSize} 
        filled={item?.iconFilled}
      />
    </motion.div>
  
});







// Container for one location layer — owns the initialIdsRef so newly added
// pins animate in immediately without inheriting a large stagger delay.
const LocationLayer = memo(function LocationLayer({
  layer, zoomRef, controlMode, colors,
  selectedId, selectedLocationIds, onSelect, onDragEnd, onContextMenu,
  fontFamily, mapLayersRef, hiddenLayerIds, pushHistory, currentAbs
}) {
  const [hoveredId, setHoveredId] = useState(null);
  const rawCollection = layer.collection || [];
  const collection = useMemo(
    () => [...rawCollection]
      .sort((a, b) => (a.y ?? 0) - (b.y ?? 0))
      .map((item) => resolveTimestampedItem(item, currentAbs)),
    [rawCollection, currentAbs]
  );

  // Track IDs present at initial mount — newly added pins get index 0 (no delay).
  const initialIdsRef = useRef(null);
  if (initialIdsRef.current === null && collection.length > 0) {
    initialIdsRef.current = new Set(collection.map((item) => item.id));
  }
  const animIndex = (itemId, index) =>
    initialIdsRef.current?.has(itemId) ? index : 0;

  return (
    <div style={{ position: 'absolute', left: 0, top: 0 }}>
      {collection.map((item, i) => (
        <LocationPin
          key={item.id}
          index={animIndex(item.id, i)}
          item={item}
          layer={layer}
          zoomRef={zoomRef}
          controlMode={controlMode}
          colors={colors}
          hoveredId={hoveredId}
          setHoveredId={setHoveredId}
          selectedId={selectedId}
          selectedLocationIds={selectedLocationIds}
          onSelect={onSelect}
          onDragEnd={onDragEnd}
          onContextMenu={onContextMenu}
          showLabel={layer.showLabels}
          fontFamily={fontFamily}
          mapLayersRef={mapLayersRef}
          hiddenLayerIds={hiddenLayerIds}
          pushHistory={pushHistory}
        />
      ))}
    </div>
  );
});


// ── Text annotation rendering ────────────────────────────────────────────

const TextItem = memo(function TextItem({
  item, layer, zoomRef, controlMode, colors,
  isSelected, isHovered, setHoveredId, selectedTextIds,
  onSelect, onDragEnd, onWidthChange, onRotationChange, onContextMenu,
  mapLayersRef, hiddenLayerIds, pushHistory,
}) {
  const dragRef = useRef(null);
  const resizeRef = useRef(null);
  const rotateRef = useRef(null);
  const boxRef = useRef(null);

  const onPointerDown = useCallback((e) => {
    if (controlMode !== 'select') return;
    if (e.button === 2) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: item.x,
      startY: item.y,
      moved: false,
      peers: null,
    };
    // Multi-drag peers
    if (selectedTextIds?.size > 1 && selectedTextIds.has(item.id)) {
      const container = e.currentTarget.parentElement;
      if (container) {
        const peers = [];
        const els = container.querySelectorAll('[data-text-id]');
        for (const el of els) {
          const tid = el.dataset.textId;
          if (tid === item.id || !selectedTextIds.has(tid)) continue;
          peers.push({ el, startLeft: parseFloat(el.style.left) || 0, startTop: parseFloat(el.style.top) || 0 });
        }
        dragRef.current.peers = peers;
      }
    }
  }, [controlMode, item.x, item.y, item.id, selectedTextIds]);

  const onPointerMove = useCallback((e) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startClientX;
    const dy = e.clientY - dragRef.current.startClientY;
    const zoom = zoomRef.current;
    const worldDx = dx / zoom;
    const worldDy = dy / zoom;
    if (Math.abs(dx) >= 4 || Math.abs(dy) >= 4) dragRef.current.moved = true;
    if (dragRef.current.moved) {
      const finalX = dragRef.current.startX + worldDx;
      const finalY = dragRef.current.startY + worldDy;
      dragRef.current.currentX = finalX;
      dragRef.current.currentY = finalY;
      e.currentTarget.style.left = `${finalX}px`;
      e.currentTarget.style.top = `${finalY}px`;
      if (dragRef.current.peers) {
        for (const peer of dragRef.current.peers) {
          peer.el.style.left = `${peer.startLeft + worldDx}px`;
          peer.el.style.top = `${peer.startTop + worldDy}px`;
        }
      }
    }
  }, [zoomRef]);

  const onPointerUp = useCallback((e) => {
    if (!dragRef.current) return;
    if (e.button === 2) { dragRef.current = null; return; }
    e.currentTarget.releasePointerCapture(e.pointerId);
    if (dragRef.current.moved) {
      const finalX = dragRef.current.currentX ?? dragRef.current.startX;
      const finalY = dragRef.current.currentY ?? dragRef.current.startY;
      onDragEnd(item.id, layer.id, finalX, finalY);
    } else {
      onSelect(item, layer.id, e);
    }
    dragRef.current = null;
  }, [item, layer, onDragEnd, onSelect]);

  const fontSize = item.fontSize ?? 16;
  const fontFamily = item.fontFamily || 'sans-serif';
  const fontWeight = item.fontWeight || 'normal';
  const color = item.color || '#ffffff';
  const rotation = item.rotation ?? 0;
  const width = item.width ?? null; // null = auto
  const textAlign = item.textAlign || 'left';

  // ── Rotate handle: drag circle above the box ──
  const onRotatePointerDown = useCallback((e) => {
    if (controlMode !== 'select') return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const box = boxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    rotateRef.current = { cx, cy, startRotation: rotation };
  }, [controlMode, rotation]);

  const onRotatePointerMove = useCallback((e) => {
    if (!rotateRef.current) return;
    const { cx, cy } = rotateRef.current;
    const angle = Math.atan2(e.clientX - cx, -(e.clientY - cy)) * (180 / Math.PI);
    const snapped = e.shiftKey ? Math.round(angle / 15) * 15 : Math.round(angle);
    const box = boxRef.current;
    if (box) box.style.transform = `translate(-50%, -50%) rotate(${snapped}deg)`;
    rotateRef.current.currentAngle = snapped;
  }, []);

  const onRotatePointerUp = useCallback((e) => {
    if (!rotateRef.current) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    const finalAngle = rotateRef.current.currentAngle ?? rotateRef.current.startRotation;
    rotateRef.current = null;
    onRotationChange?.(item.id, layer.id, finalAngle);
  }, [item.id, layer.id, onRotationChange]);

  // ── Resize handle: drag right edge to change width ──
  const onResizePointerDown = useCallback((e) => {
    if (controlMode !== 'select') return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeRef.current = { startClientX: e.clientX, startWidth: width ?? e.currentTarget.parentElement.offsetWidth };
  }, [controlMode, width]);

  const onResizePointerMove = useCallback((e) => {
    if (!resizeRef.current) return;
    const dx = e.clientX - resizeRef.current.startClientX;
    const zoom = zoomRef.current;
    const worldDx = dx / zoom;
    const newWidth = Math.max(20, resizeRef.current.startWidth + worldDx);
    const parent = e.currentTarget.parentElement;
    if (parent) parent.style.width = `${newWidth}px`;
  }, [zoomRef]);

  const onResizePointerUp = useCallback((e) => {
    if (!resizeRef.current) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    const dx = e.clientX - resizeRef.current.startClientX;
    const zoom = zoomRef.current;
    const worldDx = dx / zoom;
    const newWidth = Math.max(20, resizeRef.current.startWidth + worldDx);
    resizeRef.current = null;
    onWidthChange?.(item.id, layer.id, Math.round(newWidth));
  }, [zoomRef, item.id, layer.id, onWidthChange]);

  return (
    <div
      ref={boxRef}
      data-text-id={item.id}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerEnter={() => controlMode === 'select' && setHoveredId(item.id)}
      onPointerLeave={() => setHoveredId((prev) => prev === item.id ? null : prev)}
      onContextMenu={controlMode === 'select' ? (e) => { e.preventDefault(); e.stopPropagation(); onContextMenu?.(item, layer, e); } : undefined}
      style={{
        position: 'absolute',
        left: item.x,
        top: item.y,
        transform: `translate(-50%, -50%)${rotation ? ` rotate(${rotation}deg)` : ''}`,
        transformOrigin: 'center center',
        pointerEvents: controlMode === 'select' ? 'auto' : 'none',
        cursor: controlMode === 'select' ? 'pointer' : undefined,
        zIndex: isHovered || isSelected ? 10 : 1,
        ...(width ? { width } : {}),
        ...(isSelected ? { outline: '2px solid white', outlineOffset: 2, borderRadius: 4 } : {}),
      }}
    >
      <div style={{
        fontSize,
        fontFamily,
        fontWeight,
        color,
        textAlign,
        whiteSpace: 'pre-wrap',
        userSelect: 'none',
        wordBreak: 'break-word',
        textShadow: '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000',
      }}>
        {item.text || 'Text'}
      </div>
      {/* Resize handle — right edge */}
      {isSelected && controlMode === 'select' && (
        <div
          onPointerDown={onResizePointerDown}
          onPointerMove={onResizePointerMove}
          onPointerUp={onResizePointerUp}
          style={{
            position: 'absolute',
            right: -4,
            top: 0,
            bottom: 0,
            width: 8,
            cursor: 'ew-resize',
            background: 'transparent',
          }}
        />
      )}
      {/* Rotation handle — circle above the box with a connecting line */}
      {isSelected && controlMode === 'select' && (
        <div style={{ position: 'absolute', left: '50%', top: -28, transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', pointerEvents: 'none' }}>
          <div
            onPointerDown={onRotatePointerDown}
            onPointerMove={onRotatePointerMove}
            onPointerUp={onRotatePointerUp}
            style={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              background: 'white',
              border: '2px solid rgba(255,255,255,0.8)',
              cursor: 'grab',
              pointerEvents: 'auto',
            }}
          />
          <div style={{ width: 1, height: 14, background: 'rgba(255,255,255,0.5)' }} />
        </div>
      )}
    </div>
  );
});

const TextLayer = memo(function TextLayer({
  layer, zoomRef, controlMode, colors,
  selectedId, selectedTextIds,
  onSelect, onDragEnd, onWidthChange, onRotationChange, onContextMenu,
  mapLayersRef, hiddenLayerIds, pushHistory, currentAbs,
}) {
  const [hoveredId, setHoveredId] = useState(null);
  const rawCollection = layer.collection || [];
  const collection = useMemo(
    () => rawCollection.map((item) => resolveTimestampedItem(item, currentAbs)),
    [rawCollection, currentAbs],
  );

  return (
    <div style={{ position: 'absolute', left: 0, top: 0 }}>
      {collection.map((item) => (
        <TextItem
          key={item.id}
          item={item}
          layer={layer}
          zoomRef={zoomRef}
          controlMode={controlMode}
          colors={colors}
          isSelected={selectedTextIds?.has(item.id)}
          isHovered={hoveredId === item.id}
          setHoveredId={setHoveredId}
          selectedTextIds={selectedTextIds}
          onSelect={onSelect}
          onDragEnd={onDragEnd}
          onWidthChange={onWidthChange}
          onRotationChange={onRotationChange}
          onContextMenu={onContextMenu}
          mapLayersRef={mapLayersRef}
          hiddenLayerIds={hiddenLayerIds}
          pushHistory={pushHistory}
        />
      ))}
    </div>
  );
});


// ── SVG layers ───────────────────────────────────────────────────────────

// Single region polygon — rendered inside the layer's <svg>.
// Uses a translate transform on the <g> so live drag only mutates the DOM
// attribute without touching React state.
const RegionItem = memo(({
  item, layer, zoomRef, colors,
  isSelected, isHovered, setHoveredId, selectedRegionIds,
  controlMode, onSelect, onDragEnd, onContextMenu,
  isEditing, pushHistory
}) => {
  // Hide while vertex editing — VertexEditOverlay owns the visual during editing
  
  const gRef = useRef(null);
  const dragRef = useRef(null);
  const isSelectable = controlMode === 'select';
  const isLocked = item.locked;
  const entity = useEntitiesStore((s) => s.byId[item.entityId]);
  const pts = (item.points || []).map((p) => `${p.x},${p.y}`).join(' ');
  const [bgColor, setBgColor] = useState(item?.bgColor || '#3498db');

  const getEntityColor = useGetEntityColor(colors);
  const color = getEntityColor(entity) || '#3498db';

  useColorManagement(colors, item?.bgColor || color, setBgColor);

  const a = item.opacity ?? 0.2;

  const onPointerDown = useCallback((e) => {
    if (!isSelectable || e.button !== 0) return;
    e.stopPropagation();
    gRef.current?.setPointerCapture(e.pointerId);
    if (!isLocked) gRef.current.style.cursor = 'grabbing';
    dragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: item.x ?? 0,
      startY: item.y ?? 0,
      moved: false,
      locked: isLocked,
      peers: null,
    };
    // Collect peer region elements for multi-drag
    if (!isLocked && selectedRegionIds?.size > 1 && selectedRegionIds.has(item.id)) {
      const parentSvg = gRef.current?.parentElement;
      if (parentSvg) {
        const peers = [];
        const gs = parentSvg.querySelectorAll('[data-item-id]');
        for (const g of gs) {
          const rid = g.dataset.itemId;
          if (rid === item.id || !selectedRegionIds.has(rid)) continue;
          const t = g.getAttribute('transform') || '';
          const m = t.match(/translate\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/);
          peers.push({ el: g, startX: m ? parseFloat(m[1]) : 0, startY: m ? parseFloat(m[2]) : 0 });
        }
        dragRef.current.peers = peers;
      }
    }
  }, [isSelectable, isLocked, item.x, item.y, item.id, selectedRegionIds]);

  const onPointerMove = useCallback((e) => {
    if (!dragRef.current || dragRef.current.locked) return;
    const dx = e.clientX - dragRef.current.startClientX;
    const dy = e.clientY - dragRef.current.startClientY;
    if (Math.abs(dx) >= 4 || Math.abs(dy) >= 4) dragRef.current.moved = true;
    if (dragRef.current.moved) {
      const zoom = zoomRef.current;
      const newX = dragRef.current.startX + dx / zoom;
      const newY = dragRef.current.startY + dy / zoom;
      gRef.current?.setAttribute('transform', `translate(${newX}, ${newY})`);
      // Move peers by same world-space delta
      if (dragRef.current.peers) {
        const wdx = dx / zoom;
        const wdy = dy / zoom;
        for (const p of dragRef.current.peers) {
          p.el.setAttribute('transform', `translate(${p.startX + wdx}, ${p.startY + wdy})`);
        }
      }
    }
  }, [zoomRef]);

  const onPointerUp = useCallback((e) => {
    if (!dragRef.current) return;
    if (e.button === 2) { dragRef.current = null; return; }
    gRef.current?.releasePointerCapture(e.pointerId);
    if (!isLocked) gRef.current.style.cursor = 'grab';
    const zoom = zoomRef.current;
    if (dragRef.current.moved) {
      const newX = dragRef.current.startX + (e.clientX - dragRef.current.startClientX) / zoom;
      const newY = dragRef.current.startY + (e.clientY - dragRef.current.startClientY) / zoom;
      onDragEnd(item.id, layer.id, newX, newY);
    } else {
      onSelect(item, layer, e);
    }
    dragRef.current = null;
  }, [zoomRef, item, layer, onDragEnd, onSelect, isLocked]);

  const cursor = !isSelectable ? 'default' : isLocked ? 'pointer' : 'grab';

  if (isEditing) return null;

  return (
    <g
      ref={gRef}
      data-item-id={item.id}
      transform={`translate(${item.x ?? 0}, ${item.y ?? 0})`}
      style={{ cursor, pointerEvents: isSelectable ? 'auto' : 'none' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerEnter={() => isSelectable && setHoveredId(item.id)}
      onPointerLeave={() => isSelectable && setHoveredId((prev) => prev === item.id ? null : prev)}
      onContextMenu={(e) => { if (!isSelectable) return; e.preventDefault(); e.stopPropagation(); onContextMenu?.(item, layer, e); }}
    >
      {/* Selection halo — rendered behind so the real border is always visible */}
      {isSelected && (
        <polygon
          points={pts}
          fill="none"
          stroke="#fff"
          strokeWidth={(item.borderWidth ?? 2) + 4}
          strokeOpacity={0.7}
          vectorEffect="non-scaling-stroke"
        />
      )}
      <polygon
        points={pts}
        fill={bgColor}
        fillOpacity={isHovered ? Math.min(a + 0.15, 1) : a}
        stroke={item.borderColor || bgColor}
        strokeWidth={item.borderWidth ?? 2}
        strokeDasharray={item.borderStyle || undefined}
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
});

// Label rendered as an HTML div at the polygon centroid, counter-scaled like LocationPin.
const RegionLabel = memo(({ item, fontFamily }) => {
  const entity = useEntitiesStore((s) => s.byId[item.entityId]);
  if (!entity?.name) return null;

  const pts = item.points || [];
  if (pts.length === 0) return null;
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length + (item.x ?? 0);
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length + (item.y ?? 0);

  return (
    <div
      style={{
        position: 'absolute',
        left: cx,
        top: cy,
        transform: 'translate(-50%, -50%) scale(var(--inv-z))',
        transformOrigin: '50% 50%',
        pointerEvents: 'none',
        whiteSpace: 'nowrap',
        fontSize: 13,
        fontFamily: fontFamily || 'sans-serif',
        fontWeight: 600,
        color: '#000',
        background: '#ffffffbb',
        padding: '1px 6px',
        borderRadius: 4,
        userSelect: 'none',
      }}>
      {entity.name}
    </div>
  );
});

// Container for one region layer — SVG polygons + HTML labels as siblings.
const RegionLayer = memo(({
  layer, zoomRef, fontFamily, colors,
  controlMode, selectedRegionId, selectedRegionIds, editingRegionId,
  onRegionSelect, onRegionDragEnd, onRegionContextMenu,
  pushHistory, currentAbs
}) => {
  const [hoveredId, setHoveredId] = useState(null);
  const rawCollection = layer.collection || [];
  const collection = useMemo(() => rawCollection.map((item) => resolveTimestampedItem(item, currentAbs)), [rawCollection, currentAbs]);

  return (
    <div style={{ position: 'absolute', left: 0, top: 0 }}>
      {/* Polygon shapes */}
      <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}>
        {collection.map((item) => {
          if (!item.points || item.points.length < 3) return null;
          return (
            <RegionItem
              key={item.id}
              item={item}
              layer={layer}
              zoomRef={zoomRef}
              isSelected={selectedRegionId === item.id || selectedRegionIds?.has?.(item.id)}
              isHovered={hoveredId === item.id}
              setHoveredId={setHoveredId}
              selectedRegionIds={selectedRegionIds}
              controlMode={controlMode}
              onSelect={onRegionSelect}
              onDragEnd={onRegionDragEnd}
              onContextMenu={onRegionContextMenu}
              colors={colors}
              isEditing={editingRegionId === item.id}
              pushHistory={pushHistory}
            />
          );
        })}
      </svg>
    </div>
  );
});

// ── Road / Path layer ────────────────────────────────────────────────────

// Single interactive road — rendered inside the layer's <svg>.
// Uses a translate transform on the <g> so live drag only mutates the DOM
// attribute without touching React state. A wide transparent polyline acts as
// the hit area so users can easily click on thin strokes.
const RoadItem = memo(({
  item, layer, zoomRef, colors,
  isSelected, isHovered, setHoveredId, selectedRoadIds,
  controlMode, onSelect, onDragEnd, onContextMenu,
  isEditing, pushHistory
}) => {
  
  const gRef = useRef(null);
  const dragRef = useRef(null);
  const isSelectable = controlMode === 'select';
  const isLocked = item.locked;
  const entity = useEntitiesStore((s) => s.byId[item.entityId]);
  const smoothD = useMemo(() => pointsToSmoothPath(item.points || []), [item.points]);
  const [strokeColor, setStrokeColor] = useState(item?.color || '#e74c3c');

  const getEntityColor = useGetEntityColor(colors);
  const color = getEntityColor(entity) || '#e74c3c';
  useColorManagement(colors, item?.color || color, setStrokeColor);

  const strokeWidth = item.width ?? 3;
  const opacity = item.opacity ?? 1;
  const dashArray = item.dashArray || undefined;

  const onPointerDown = useCallback((e) => {
    if (!isSelectable || e.button !== 0) return;
    e.stopPropagation();
    gRef.current?.setPointerCapture(e.pointerId);
    if (!isLocked) gRef.current.style.cursor = 'grabbing';
    dragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: item.x ?? 0,
      startY: item.y ?? 0,
      moved: false,
      locked: isLocked,
      peers: null,
    };
    // Collect peer road elements for multi-drag
    if (!isLocked && selectedRoadIds?.size > 1 && selectedRoadIds.has(item.id)) {
      const parentSvg = gRef.current?.parentElement;
      if (parentSvg) {
        const peers = [];
        const gs = parentSvg.querySelectorAll('[data-item-id]');
        for (const g of gs) {
          const rid = g.dataset.itemId;
          if (rid === item.id || !selectedRoadIds.has(rid)) continue;
          const t = g.getAttribute('transform') || '';
          const m = t.match(/translate\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/);
          peers.push({ el: g, startX: m ? parseFloat(m[1]) : 0, startY: m ? parseFloat(m[2]) : 0 });
        }
        dragRef.current.peers = peers;
      }
    }
  }, [isSelectable, isLocked, item.x, item.y, item.id, selectedRoadIds]);

  const onPointerMove = useCallback((e) => {
    if (!dragRef.current || dragRef.current.locked) return;
    const dx = e.clientX - dragRef.current.startClientX;
    const dy = e.clientY - dragRef.current.startClientY;
    if (Math.abs(dx) >= 4 || Math.abs(dy) >= 4) dragRef.current.moved = true;
    if (dragRef.current.moved) {
      const zoom = zoomRef.current;
      const newX = dragRef.current.startX + dx / zoom;
      const newY = dragRef.current.startY + dy / zoom;
      gRef.current?.setAttribute('transform', `translate(${newX}, ${newY})`);
      // Move peers by same world-space delta
      if (dragRef.current.peers) {
        const wdx = dx / zoom;
        const wdy = dy / zoom;
        for (const p of dragRef.current.peers) {
          p.el.setAttribute('transform', `translate(${p.startX + wdx}, ${p.startY + wdy})`);
        }
      }
    }
  }, [zoomRef]);

  const onPointerUp = useCallback((e) => {
    if (!dragRef.current) return;
    if (e.button === 2) { dragRef.current = null; return; }
    gRef.current?.releasePointerCapture(e.pointerId);
    if (!isLocked) gRef.current.style.cursor = 'grab';
    const zoom = zoomRef.current;
    if (dragRef.current.moved) {
      const newX = dragRef.current.startX + (e.clientX - dragRef.current.startClientX) / zoom;
      const newY = dragRef.current.startY + (e.clientY - dragRef.current.startClientY) / zoom;
      onDragEnd(item.id, layer.id, newX, newY);
    } else {
      onSelect(item, layer, e);
    }
    dragRef.current = null;
  }, [zoomRef, item, layer, onDragEnd, onSelect, isLocked]);

  const cursor = !isSelectable ? 'default' : isLocked ? 'pointer' : 'grab';
  const hitWidth = Math.max(strokeWidth * 3, 14);


  if (isEditing) return null;

  return (
    <g
      ref={gRef}
      data-item-id={item.id}
      transform={`translate(${item.x ?? 0}, ${item.y ?? 0})`}
      style={{ cursor, pointerEvents: isSelectable ? 'auto' : 'none' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerEnter={() => isSelectable && setHoveredId(item.id)}
      onPointerLeave={() => isSelectable && setHoveredId((prev) => prev === item.id ? null : prev)}
      onContextMenu={(e) => { if (!isSelectable) return; e.preventDefault(); e.stopPropagation(); onContextMenu?.(item, layer, e); }}
    >
      {/* Wide transparent hit area for easier clicking on thin lines */}
      <path
        d={smoothD}
        fill="none"
        stroke="transparent"
        strokeWidth={hitWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {/* Selection / hover halo */}
      {(isSelected || isHovered) && (
        <path
          d={smoothD}
          fill="none"
          stroke="#fff"
          strokeWidth={strokeWidth + 4}
          strokeOpacity={isSelected ? 0.9 : 0.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
      {/* Visible stroke */}
      <path
        d={smoothD}
        fill="none"
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        strokeOpacity={opacity}
        strokeDasharray={dashArray}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
});

// Label rendered as an HTML div at the midpoint of the road, counter-scaled like LocationPin.
const RoadLabel = memo(({ item, fontFamily }) => {
  const entity = useEntitiesStore((s) => s.byId[item.entityId]);
  if (!entity?.name) return null;
  const pts = item.points || [];
  if (pts.length < 2) return null;
  const mid = Math.floor(pts.length / 2);
  const mx = pts[mid].x + (item.x ?? 0);
  const my = pts[mid].y + (item.y ?? 0);
  return (
    <div
      style={{
        position: 'absolute',
        left: mx,
        top: my,
        transform: 'translate(-50%, -50%) scale(var(--inv-z))',
        transformOrigin: '50% 50%',
        pointerEvents: 'none',
        whiteSpace: 'nowrap',
        fontSize: 12,
        fontFamily: fontFamily || 'sans-serif',
        fontWeight: 600,
        color: '#000',
        background: '#ffffffbb',
        padding: '1px 6px',
        borderRadius: 4,
        userSelect: 'none',
      }}>
      {entity.name}
    </div>
  );
});

// Container for one road layer — SVG polylines + HTML labels as siblings.
const RoadLayer = memo(({
  layer, zoomRef, fontFamily, colors,
  controlMode, selectedRoadId, selectedRoadIds, editingRoadId,
  onRoadSelect, onRoadDragEnd, onRoadContextMenu,
  pushHistory, currentAbs
}) => {
  const [hoveredId, setHoveredId] = useState(null);
  const rawCollection = layer.collection || [];
  const collection = useMemo(() => rawCollection.map((item) => resolveTimestampedItem(item, currentAbs)), [rawCollection, currentAbs]);
  return (
    <div style={{ position: 'absolute', left: 0, top: 0 }}>
      <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}>
        {collection.map((item) => {
          if (!item.points || item.points.length < 2) return null;
          return (
            <RoadItem
              key={item.id}
              item={item}
              layer={layer}
              zoomRef={zoomRef}
              isSelected={selectedRoadId === item.id || selectedRoadIds?.has?.(item.id)}
              isHovered={hoveredId === item.id}
              setHoveredId={setHoveredId}
              selectedRoadIds={selectedRoadIds}
              controlMode={controlMode}
              onSelect={onRoadSelect}
              onDragEnd={onRoadDragEnd}
              onContextMenu={onRoadContextMenu}
              colors={colors}
              isEditing={editingRoadId === item.id}
              pushHistory={pushHistory}
            />
          );
        })}
      </svg>
    </div>
  );
});











// ── MapLayersOverlay (main export) ─────────────────────────────────────────────

export const MapLayersOverlay = ({
  mapLayers, panRef, zoomRef, controlMode, selectedLayerId, colors,
  selectedId, selectedLocationIds, onSelect, onDragEnd, onPinContextMenu,
  selectedRegionId, selectedRegionIds, onRegionSelect, onRegionDragEnd, onRegionContextMenu,
  editingRegionId,
  selectedRoadId, selectedRoadIds, onRoadSelect, onRoadDragEnd, onRoadContextMenu,
  editingRoadId,
  selectedTextIds, onTextSelect, onTextDragEnd, onTextWidthChange, onTextRotationChange, onTextContextMenu,
  canvasRef, mapLayersRef,
  pushHistory,
  currentAbs,
  hiddenLayerIds
}) => {
  const fontFamily = useStateStore((s) => s.state?.ui?.fontFamily);
  const worldRef = useRef(null);
  const htmlRef = useRef(null);

  // Forward wheel events from interactive overlay elements to the PixiJS canvas
  // so zoom still works when the mouse is over a pin or region.
  const forwardWheel = useCallback((e) => {
    const canvas = canvasRef?.current?.querySelector('canvas');
    if (!canvas) return;
    canvas.dispatchEvent(new WheelEvent('wheel', {
      bubbles: true,
      cancelable: e.cancelable,
      deltaX: e.deltaX,
      deltaY: e.deltaY,
      deltaZ: e.deltaZ,
      deltaMode: e.deltaMode,
      clientX: e.clientX,
      clientY: e.clientY,
      ctrlKey: e.ctrlKey,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      metaKey: e.metaKey,
    }));
  }, [canvasRef]);

  // Direct-DOM sync: read panRef / zoomRef every frame and set the
  // world-container transform imperatively.  Both the SVG container
  // (regions/roads) and the HTML container (pins/labels) share the same
  // translate+scale transform.  Pins/labels use a CSS counter-scale
  // (--inv-z) so they stay at constant screen size.
  // Gate: skip DOM writes when the camera hasn't moved.
  useEffect(() => {
    let raf;
    let prevPx = NaN, prevPy = NaN, prevZ = NaN;
    const sync = () => {
      const z = zoomRef.current;
      const p = panRef.current;
      // Gate — skip DOM writes when camera hasn't moved
      if (p.x === prevPx && p.y === prevPy && z === prevZ) {
        raf = requestAnimationFrame(sync);
        return;
      }
      prevPx = p.x; prevPy = p.y; prevZ = z;
      const transform = `translate(${p.x}px, ${p.y}px) scale(${z})`;
      // Sync SVG world container (regions / roads)
      const el = worldRef.current;
      if (el) el.style.transform = transform;
      // Sync HTML world container (pins / labels) — same transform
      const hEl = htmlRef.current;
      if (hEl) {
        hEl.style.transform = transform;
        hEl.style.setProperty('--inv-z', 1 / z);
        if (hEl.style.opacity !== '1') hEl.style.opacity = '1';
      }
      raf = requestAnimationFrame(sync);
    };
    raf = requestAnimationFrame(sync);
    return () => cancelAnimationFrame(raf);
  }, [panRef, zoomRef]);

  // Filter to only overlay layers (skip image layers — PixiJS handles those)
  const overlayLayers = useMemo(() =>
    (mapLayers || []).filter((l) => l.type !== 'image'),
  [mapLayers]);

  return (
    <div
      onWheel={forwardWheel}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 1,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}>
      {/* World container — SVG content scaled by zoom */}
      <div
        ref={worldRef}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          transformOrigin: '0 0',
        }}
      >
        {overlayLayers.map((layer) => {
          if (hiddenLayerIds?.includes(layer.id)) return null;

          // ── vector layers (region / path) ──
          if (layer.type === 'region') {
            return (
              <RegionLayer
                key={layer.id}
                layer={layer}
                zoomRef={zoomRef}
                fontFamily={fontFamily}
                controlMode={controlMode}
                selectedRegionId={selectedRegionId}
                selectedRegionIds={selectedRegionIds}
                editingRegionId={editingRegionId}
                onRegionSelect={onRegionSelect}
                onRegionDragEnd={onRegionDragEnd}
                onRegionContextMenu={onRegionContextMenu}
                colors={colors}
                pushHistory={pushHistory}
                currentAbs={currentAbs}
              />
            );
          }

          if (layer.type === 'road') {
            return (
              <RoadLayer
                key={layer.id}
                layer={layer}
                zoomRef={zoomRef}
                fontFamily={fontFamily}
                controlMode={controlMode}
                selectedRoadId={selectedRoadId}
                selectedRoadIds={selectedRoadIds}
                editingRoadId={editingRoadId}
                onRoadSelect={onRoadSelect}
                onRoadDragEnd={onRoadDragEnd}
                onRoadContextMenu={onRoadContextMenu}
                colors={colors}
                pushHistory={pushHistory}
                currentAbs={currentAbs}
              />
            );
          }

          return null;
        })}
      </div>

      {/* World-space HTML container — same transform as SVG container.
          Pins/labels counter-scale via var(--inv-z) for constant screen size. */}
      <div
        ref={htmlRef}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          transformOrigin: '0 0',
          pointerEvents: 'none',
          opacity: 0,
        }}
      >
        {overlayLayers.map((layer) => {
          if (hiddenLayerIds?.includes(layer.id)) return null;

          // ── location layer ──
          if (layer.type === 'location') {
            return (
              <LocationLayer
                key={layer.id}
                layer={layer}
                zoomRef={zoomRef}
                controlMode={controlMode}
                colors={colors}
                selectedId={selectedId}
                selectedLocationIds={selectedLocationIds}
                onSelect={onSelect}
                onDragEnd={onDragEnd}
                onContextMenu={onPinContextMenu}
                fontFamily={fontFamily}
                mapLayersRef={mapLayersRef}
                hiddenLayerIds={hiddenLayerIds}
                pushHistory={pushHistory}
                currentAbs={currentAbs}
              />
            );
          }

          // ── region labels ──
          if (layer.type === 'region' && layer.showLabels) {
            return (
              <div key={`${layer.id}-labels`} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
                {(layer.collection || []).map((raw) => resolveTimestampedItem(raw, currentAbs)).filter((item) => item.points?.length >= 3).map((item) => (
                  <RegionLabel key={item.id} item={item} fontFamily={fontFamily} />
                ))}
              </div>
            );
          }

          // ── road labels ──
          if (layer.type === 'road' && layer.showLabels) {
            return (
              <div key={`${layer.id}-labels`} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
                {(layer.collection || []).map((raw) => resolveTimestampedItem(raw, currentAbs)).filter((item) => item.points?.length >= 2).map((item) => (
                  <RoadLabel key={item.id} item={item} fontFamily={fontFamily} />
                ))}
              </div>
            );
          }

          // ── text layer ──
          if (layer.type === 'text') {
            return (
              <TextLayer
                key={layer.id}
                layer={layer}
                zoomRef={zoomRef}
                controlMode={controlMode}
                colors={colors}
                selectedId={null}
                selectedTextIds={selectedTextIds}
                onSelect={onTextSelect}
                onDragEnd={onTextDragEnd}
                onWidthChange={onTextWidthChange}
                onRotationChange={onTextRotationChange}
                onContextMenu={onTextContextMenu}
                mapLayersRef={mapLayersRef}
                hiddenLayerIds={hiddenLayerIds}
                pushHistory={pushHistory}
                currentAbs={currentAbs}
              />
            );
          }

          // ── procedural layers are rendered by PixiJS (CartographySurface) ──
          return null;
        })}
      </div>
    </div>
  );
};
