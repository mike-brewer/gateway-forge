




// VertexEditOverlay.jsx
//
// Full-surface overlay for editing the vertices of an existing region OR road.
// It applies the same rAF world-transform pattern as MapLayersOverlay so the
// SVG/handles track the PixiJS camera with zero-frame lag.
//
// Live drag updates the SVG element directly (zero React re-renders during move).
// Commit on pointer-up syncs back to React state.
// The original RegionItem/RoadItem is hidden in MapLayersOverlay while active.
//
// Snap behaviour
// ──────────────
// While dragging a vertex, all region/road vertices and location pin positions
// from the current layer set are tested. If the cursor falls within SNAP_PX
// screen pixels of a candidate the vertex snaps to it. The snap ring is updated
// imperatively on the SVG (no React state) so there are no re-renders mid-drag.
//
// isPath=false → closed <polygon>  (region mode, default)
// isPath=true  → open  <polyline> (road/path mode)

import { useCallback, useEffect, useRef } from "react";
import { buildSnapPoints, findSnap, SNAP_PX } from "./utils/snap";
import { pointsToSmoothPath } from "./utils/draw";
import { nextVertexId } from "./hooks/useVertexEditing";


// ── helpers ───────────────────────────────────────────────────────────────────

const pointToSegmentDist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};


// ── VertexHandle ──────────────────────────────────────────────────────────────

const VertexHandle = ({
  index, point, zoomRef, panRef,
  onChange, onCommit, onRemove,
  snapPointsRef, onSnapChange,
}) => {
  const elRef   = useRef(null);
  const dragRef = useRef(null);

  const applySnap = useCallback((rawX, rawY) => {
    const threshold = SNAP_PX / zoomRef.current;
    const snap = findSnap(snapPointsRef?.current ?? [], rawX, rawY, threshold);
    onSnapChange?.(snap);
    return snap ?? { x: rawX, y: rawY };
  }, [zoomRef, snapPointsRef, onSnapChange]);

  const onPointerDown = useCallback((e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    elRef.current?.setPointerCapture(e.pointerId);
    if (elRef.current) elRef.current.style.cursor = 'grabbing';
    dragRef.current = { startClientX: e.clientX, startClientY: e.clientY, startX: point.x, startY: point.y };
    if (elRef.current) elRef.current.dataset.dragging = '1';
  }, [point.x, point.y]);

  const onContextMenu = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    onRemove?.(index);
  }, [index, onRemove]);

  const onPointerMove = useCallback((e) => {
    if (!dragRef.current) return;
    const zoom = zoomRef.current;
    const pan = panRef.current;
    const rawX = dragRef.current.startX + (e.clientX - dragRef.current.startClientX) / zoom;
    const rawY = dragRef.current.startY + (e.clientY - dragRef.current.startClientY) / zoom;
    const { x, y } = applySnap(rawX, rawY);
    // Update screen position directly
    if (elRef.current) {
      elRef.current.style.left = `${x * zoom + pan.x}px`;
      elRef.current.style.top  = `${y * zoom + pan.y}px`;
      elRef.current.dataset.wx = x;
      elRef.current.dataset.wy = y;
    }
    onChange(index, x, y);
  }, [zoomRef, panRef, index, onChange, applySnap]);

  const onPointerUp = useCallback((e) => {
    if (!dragRef.current) return;
    elRef.current?.releasePointerCapture(e.pointerId);
    if (elRef.current) {
      elRef.current.style.cursor = 'grab';
      delete elRef.current.dataset.dragging;
    }
    const zoom = zoomRef.current;
    const rawX = dragRef.current.startX + (e.clientX - dragRef.current.startClientX) / zoom;
    const rawY = dragRef.current.startY + (e.clientY - dragRef.current.startClientY) / zoom;
    const { x, y } = applySnap(rawX, rawY);
    onCommit(index, x, y);
    onSnapChange?.(null);
    dragRef.current = null;
  }, [zoomRef, index, onCommit, applySnap, onSnapChange]);

  // Initial screen position
  const z0 = zoomRef.current;
  const p0 = panRef.current;

  return (
    <div
      ref={elRef}
      data-wx={point.x}
      data-wy={point.y}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onContextMenu={onContextMenu}
      style={{
        position: 'absolute',
        left: point.x * z0 + p0.x,
        top: point.y * z0 + p0.y,
        width: 12,
        height: 12,
        background: '#e74c3c',
        border: '2px solid #fff',
        boxShadow: '0 0 0 1.5px #000',
        borderRadius: '50%',
        boxSizing: 'border-box',
        transform: 'translate(-50%, -50%)',
        transformOrigin: '50% 50%',
        cursor: 'grab',
        zIndex: 2,
        pointerEvents: 'auto',
      }}
    />
  );
};


// ── VertexEditOverlay ─────────────────────────────────────────────────────────

export const VertexEditOverlay = ({
  editingRegion, setEditingRegion, editingRegionRef,
  panRef, zoomRef, canvasRef, controlMode,
  mapLayersRef, hiddenLayerIds,
  isPath = false,
}) => {
  const handlesRef  = useRef(null);
  const polyRef     = useRef(null);
  const overlayRef  = useRef(null);
  const snapRingRef = useRef(null);
  const snapDotRef  = useRef(null);
  const snapWorldRef = useRef(null); // world-space snap coords; rAF converts to screen
  const isPathRef   = useRef(isPath);
  isPathRef.current = isPath;

  // Snap candidate list — rebuilt when the editing session or layers change
  const snapPointsRef = useRef([]);
  useEffect(() => {
    if (!editingRegion) return;
    snapPointsRef.current = buildSnapPoints(mapLayersRef?.current ?? [], editingRegion.itemId, hiddenLayerIds);
  }, [editingRegion?.itemId, mapLayersRef]);

  // Store snap world coords — rAF positions the SVG circles in screen space
  const onSnapChange = useCallback((snapPt) => {
    const ring = snapRingRef.current;
    const dot  = snapDotRef.current;
    if (!ring || !dot) return;
    if (snapPt) {
      snapWorldRef.current = { x: snapPt.x, y: snapPt.y };
      ring.setAttribute('display', 'block');
      dot.setAttribute('display', 'block');
    } else {
      snapWorldRef.current = null;
      ring.setAttribute('display', 'none');
      dot.setAttribute('display', 'none');
    }
  }, []);

  // Helper: convert world-space points to screen-space
  const toScreen = (pts, z, p) => pts.map((pt) => ({ x: pt.x * z + p.x, y: pt.y * z + p.y }));

  // rAF: update SVG polygon, snap circles, and vertex handles in screen space
  useEffect(() => {
    let raf;
    const sync = () => {
      const z = zoomRef.current;
      const p = panRef.current;

      // Update SVG polygon/path in screen space
      const pts = editingRegionRef.current?.points;
      if (pts && polyRef.current) {
        const sp = toScreen(pts, z, p);
        if (isPathRef.current) {
          polyRef.current.setAttribute('d', pointsToSmoothPath(sp));
        } else {
          polyRef.current.setAttribute('points', sp.map((s) => `${s.x},${s.y}`).join(' '));
        }
      }

      // Update snap indicator positions
      const sw = snapWorldRef.current;
      if (sw && snapRingRef.current && snapDotRef.current) {
        const sx = sw.x * z + p.x;
        const sy = sw.y * z + p.y;
        snapRingRef.current.setAttribute('cx', sx);
        snapRingRef.current.setAttribute('cy', sy);
        snapDotRef.current.setAttribute('cx', sx);
        snapDotRef.current.setAttribute('cy', sy);
      }

      // Update vertex handle screen positions
      const handles = handlesRef.current;
      if (handles) {
        for (const child of handles.children) {
          if (child.dataset.dragging) continue;
          const wx = parseFloat(child.dataset.wx);
          const wy = parseFloat(child.dataset.wy);
          if (!isNaN(wx) && !isNaN(wy)) {
            child.style.left = `${wx * z + p.x}px`;
            child.style.top  = `${wy * z + p.y}px`;
          }
        }
      }

      raf = requestAnimationFrame(sync);
    };
    raf = requestAnimationFrame(sync);
    return () => cancelAnimationFrame(raf);
  }, [panRef, zoomRef]);

  const forwardWheel = useCallback((e) => {
    const canvas = canvasRef?.current?.querySelector('canvas');
    if (!canvas) return;
    canvas.dispatchEvent(new WheelEvent('wheel', {
      bubbles: true, cancelable: e.cancelable,
      deltaX: e.deltaX, deltaY: e.deltaY, deltaZ: e.deltaZ, deltaMode: e.deltaMode,
      clientX: e.clientX, clientY: e.clientY,
      ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey,
    }));
  }, [canvasRef]);

  // Live vertex move — update ref only; rAF handles visual update
  const onVertexChange = useCallback((i, x, y) => {
    if (!editingRegionRef.current) return;
    const pts = [...editingRegionRef.current.points];
    pts[i] = { ...pts[i], x, y };
    editingRegionRef.current = { ...editingRegionRef.current, points: pts };
  }, [editingRegionRef]);

  // Commit to React state on drag end
  const onVertexCommit = useCallback((i, x, y) => {
    setEditingRegion((prev) => {
      if (!prev) return prev;
      const pts = [...prev.points];
      pts[i] = { ...pts[i], x, y };
      const next = { ...prev, points: pts };
      editingRegionRef.current = next;
      return next;
    });
  }, [setEditingRegion, editingRegionRef]);

  // Right-click a vertex → remove it (min 3 for polygon, min 2 for path)
  const onVertexRemove = useCallback((i) => {
    if (!editingRegionRef.current) return;
    const pts = editingRegionRef.current.points;
    const minPts = isPath ? 2 : 3;
    if (pts.length <= minPts) return;
    const newPts = pts.filter((_, idx) => idx !== i);
    const next = { ...editingRegionRef.current, points: newPts };
    editingRegionRef.current = next;
    setEditingRegion(next);
  }, [editingRegionRef, setEditingRegion, isPath]);

  // Shift+click → insert a new vertex on the nearest edge (snapped)
  const onOverlayClick = useCallback((e) => {
    if (!e.shiftKey || !editingRegionRef.current) return;
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return;
    let wx = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
    let wy = (e.clientY - rect.top  - panRef.current.y) / zoomRef.current;
    const snap = findSnap(snapPointsRef.current, wx, wy, SNAP_PX / zoomRef.current);
    if (snap) { wx = snap.x; wy = snap.y; }

    const pts = editingRegionRef.current.points;
    const n = pts.length;
    let minDist = Infinity, insertAfter = 0;
    const segCount = isPath ? n - 1 : n;
    for (let i = 0; i < segCount; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const d = pointToSegmentDist(wx, wy, a.x, a.y, b.x, b.y);
      if (d < minDist) { minDist = d; insertAfter = i; }
    }
    const newPts = [...pts.slice(0, insertAfter + 1), { x: wx, y: wy, _id: nextVertexId() }, ...pts.slice(insertAfter + 1)];
    const next = { ...editingRegionRef.current, points: newPts };
    editingRegionRef.current = next;
    setEditingRegion(next);
  }, [editingRegionRef, panRef, zoomRef, setEditingRegion, isPath]);

  if (!editingRegion) return null;
  const { points, color, opacity } = editingRegion;

  // Initial screen-space points for SSR/first paint
  const z0 = zoomRef.current;
  const p0 = panRef.current;
  const screenPts = toScreen(points, z0, p0);
  const ptStr      = screenPts.map((p) => `${p.x},${p.y}`).join(' ');
  const smoothD    = isPath ? pointsToSmoothPath(screenPts) : '';
  const strokeColor = color || (isPath ? '#f39c12' : '#3498db');
  const fillColor   = isPath ? 'none' : (color || '#3498db');
  const fillOpacity = isPath ? 0 : (opacity ?? 0.2);

  return (
    <div
      ref={overlayRef}
      onWheel={forwardWheel}
      onClick={onOverlayClick}
      style={{
        position: 'absolute', inset: 0, zIndex: 3, overflow: 'hidden',
        cursor: controlMode === 'pan' ? 'move' : 'crosshair',
        pointerEvents: controlMode === 'pan' ? 'none' : 'auto',
      }}
    >
      {/* SVG rendered in screen space — no CSS scale, always crisp */}
      <svg style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none' }}>
        {isPath ? (
          <path ref={polyRef} d={smoothD}
            fill="none" stroke={strokeColor} strokeWidth={3}
            strokeDasharray="8 4" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <polygon ref={polyRef} points={ptStr}
            fill={fillColor} fillOpacity={fillOpacity}
            stroke={fillColor} strokeWidth={2} strokeDasharray="6 4" />
        )}

        {/* Snap indicator */}
        <circle ref={snapRingRef}
          r={9} fill="none"
          stroke="#00e5ff" strokeWidth={2.5} strokeOpacity={0.9}
          display="none" />
        <circle ref={snapDotRef}
          r={3} fill="#00e5ff" fillOpacity={0.85}
          display="none" />
      </svg>

      {/* Vertex handles in screen space */}
      <div ref={handlesRef} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        {points.map((p, i) => (
          <VertexHandle
            key={p._id} index={i} point={p}
            zoomRef={zoomRef} panRef={panRef}
            onChange={onVertexChange}
            onCommit={onVertexCommit}
            onRemove={onVertexRemove}
            snapPointsRef={snapPointsRef}
            onSnapChange={onSnapChange}
          />
        ))}
      </div>
    </div>
  );
};

