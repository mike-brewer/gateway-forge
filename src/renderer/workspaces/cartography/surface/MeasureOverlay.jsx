// MeasureOverlay.jsx
//
// SVG ruler overlay for the "measure" control mode.
//
// Lifecycle:
//   Phase 1 — pointA placed, pointB not yet set:
//             Shows the A handle plus a dashed preview line that follows the cursor.
//   Phase 2 — both points placed:
//             Shows two draggable handles (A, B), a solid measurement line,
//             a pixel-distance label at the midpoint, and a wide invisible
//             hit-area on the line that accepts right-click → "Clear".
//
// All per-frame position math is done imperatively (no setState during rAF /
// drag) so there are zero React re-renders in the hot path.

import { useCallback, useEffect, useRef } from 'react';
import { useMenuStore } from '../../../stores/useMenuStore';

export const MeasureOverlay = ({
  measurePoints,   // { a:{x,y}, b:{x,y}|null } | null
  setMeasurePoints,
  panRef,
  zoomRef,
  hostRef,
}) => {
  // ── refs ───────────────────────────────────────────────────────────────────
  const worldRef       = useRef(null);   // world-transform container

  // SVG element refs — updated imperatively every rAF tick
  const svgLineRef     = useRef(null);   // solid measurement line (phase 2)
  const svgPreviewRef  = useRef(null);   // dashed preview line (phase 1)
  const hitLineRef     = useRef(null);   // invisible wide hit area (right-click)
  const handleARef     = useRef(null);
  const handleBRef     = useRef(null);
  const labelGroupRef  = useRef(null);
  const labelTextRef   = useRef(null);

  // Keep a mutable copy so rAF + drag handlers always see latest value
  const measureRef    = useRef(measurePoints);
  measureRef.current  = measurePoints;

  const setMeasureRef = useRef(setMeasurePoints);
  setMeasureRef.current = setMeasurePoints;

  // Cursor world position for phase-1 preview line
  const cursorWRef = useRef({ x: 0, y: 0 });

  // ── rAF: world-transform + imperative SVG updates ──────────────────────────
  useEffect(() => {
    let raf;
    const tick = () => {
      // Sync world transform
      const world = worldRef.current;
      if (world) {
        const z = zoomRef.current;
        const p = panRef.current;
        world.style.transform = `translate(${p.x}px,${p.y}px) scale(${z})`;
      }

      const mp = measureRef.current;
      const z  = zoomRef.current;

      if (mp?.a) {
        // Always keep handle A in sync
        handleARef.current?.setAttribute('cx', mp.a.x);
        handleARef.current?.setAttribute('cy', mp.a.y);

        if (mp.b) {
          // ── Phase 2: full line ────────────────────────────────────────────
          const ax = mp.a.x, ay = mp.a.y;
          const bx = mp.b.x, by = mp.b.y;
          const mx = (ax + bx) / 2;
          const my = (ay + by) / 2;
          const dist = Math.round(Math.hypot(bx - ax, by - ay));

          const setLine = (el) => {
            el?.setAttribute('x1', ax);
            el?.setAttribute('y1', ay);
            el?.setAttribute('x2', bx);
            el?.setAttribute('y2', by);
          };
          setLine(svgLineRef.current);
          setLine(hitLineRef.current);

          if (svgLineRef.current) svgLineRef.current.style.display = '';
          if (hitLineRef.current) hitLineRef.current.style.display = '';
          if (svgPreviewRef.current) svgPreviewRef.current.style.display = 'none';

          handleBRef.current?.setAttribute('cx', bx);
          handleBRef.current?.setAttribute('cy', by);
          if (handleBRef.current) handleBRef.current.style.display = '';

          if (labelGroupRef.current) {
            labelGroupRef.current.setAttribute('transform', `translate(${mx},${my}) scale(${1 / z})`);
            labelGroupRef.current.style.display = '';
          }
          if (labelTextRef.current) {
            labelTextRef.current.textContent = `${dist} px`;
          }
        } else {
          // ── Phase 1: preview line to cursor ──────────────────────────────
          const cur = cursorWRef.current;
          svgPreviewRef.current?.setAttribute('x1', mp.a.x);
          svgPreviewRef.current?.setAttribute('y1', mp.a.y);
          svgPreviewRef.current?.setAttribute('x2', cur.x);
          svgPreviewRef.current?.setAttribute('y2', cur.y);
          if (svgPreviewRef.current) svgPreviewRef.current.style.display = '';
          if (svgLineRef.current)    svgLineRef.current.style.display = 'none';
          if (hitLineRef.current)    hitLineRef.current.style.display = 'none';
          if (handleBRef.current)    handleBRef.current.style.display = 'none';
          if (labelGroupRef.current) labelGroupRef.current.style.display = 'none';
        }
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [panRef, zoomRef]);

  // ── Cursor tracking (phase-1 preview) ─────────────────────────────────────
  useEffect(() => {
    const host = hostRef?.current;
    if (!host) return;
    const onMove = (e) => {
      const rect = host.getBoundingClientRect();
      cursorWRef.current = {
        x: (e.clientX - rect.left  - panRef.current.x) / zoomRef.current,
        y: (e.clientY - rect.top   - panRef.current.y) / zoomRef.current,
      };
    };
    host.addEventListener('pointermove', onMove);
    return () => host.removeEventListener('pointermove', onMove);
  }, [hostRef, panRef, zoomRef]);

  // ── Drag — wired via React onPointerDown (bypasses pointer-events:none parent) ──
  const startDrag = useCallback((which, e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    let lastX = e.clientX;
    let lastY = e.clientY;

    const onMove = (e2) => {
      const z  = zoomRef.current;
      const dx = (e2.clientX - lastX) / z;
      const dy = (e2.clientY - lastY) / z;
      lastX = e2.clientX;
      lastY = e2.clientY;
      const mp = measureRef.current;
      if (!mp?.[which]) return;
      // Mutate ref directly — rAF picks it up with no React re-render
      measureRef.current = { ...mp, [which]: { x: mp[which].x + dx, y: mp[which].y + dy } };
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup',   onUp);
      // Commit to React state once on release
      setMeasureRef.current?.({ ...measureRef.current });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup',   onUp);
  }, [zoomRef]);

  // ── Right-click context menu — wired via React onContextMenu ──────────────
  const onLineContextMenu = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    const openMenu  = useMenuStore.getState().openRoot;
    const closeMenu = useMenuStore.getState().closeGroup;
    openMenu('measure-ctx', {
      type: 'custom-menu',
      position: { x: e.clientX, y: e.clientY },
      sections: [{
        options: [{
          label:  'Clear Measurement',
          icon:   'close',
          action: () => { setMeasureRef.current?.(null); closeMenu('measure-ctx'); },
        }],
      }],
    });
  }, []);

  // ── Nothing to render until point A is placed ─────────────────────────────
  if (!measurePoints?.a) return null;

  const hasLine = !!(measurePoints.a && measurePoints.b);

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 8, pointerEvents: 'none', overflow: 'hidden' }}>
      <div
        ref={worldRef}
        style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', willChange: 'transform' }}
      >
        <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>

          {/* Wide invisible hit area for right-click (line body only) */}
          <line
            ref={hitLineRef}
            stroke="transparent"
            strokeWidth={18}
            vectorEffect="non-scaling-stroke"
            onContextMenu={onLineContextMenu}
            style={{ cursor: 'context-menu', display: 'none', pointerEvents: 'visibleStroke' }}
          />

          {/* Solid measurement line */}
          <line
            ref={svgLineRef}
            stroke="#00e5ff"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            style={{ display: 'none' }}
          />

          {/* Dashed preview line (phase 1 — A placed, B not yet) */}
          <line
            ref={svgPreviewRef}
            stroke="#00e5ff"
            strokeWidth={2}
            strokeDasharray="6 4"
            vectorEffect="non-scaling-stroke"
            style={{ display: 'none' }}
          />

          {/* Handle A */}
          <circle
            ref={handleARef}
            cx={measurePoints.a.x}
            cy={measurePoints.a.y}
            r={6}
            fill="#00e5ff"
            stroke="#fff"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            onPointerDown={(e) => startDrag('a', e)}
            style={{ cursor: 'grab', pointerEvents: 'all' }}
          />

          {/* Handle B (hidden until placed) */}
          <circle
            ref={handleBRef}
            cx={measurePoints.b?.x ?? 0}
            cy={measurePoints.b?.y ?? 0}
            r={6}
            fill="#00e5ff"
            stroke="#fff"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            onPointerDown={(e) => startDrag('b', e)}
            style={{ cursor: 'grab', display: hasLine ? '' : 'none', pointerEvents: 'all' }}
          />

          {/* Distance label (counter-scaled so it stays readable at any zoom) */}
          <g ref={labelGroupRef} style={{ display: hasLine ? '' : 'none', pointerEvents: 'none' }}>
            <rect x={-40} y={-13} width={80} height={26} rx={5} fill="rgba(0,0,0,0.78)" />
            <text
              ref={labelTextRef}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#00e5ff"
              fontSize={13}
              fontFamily="monospace"
              fontWeight="bold"
            />
          </g>

        </svg>
      </div>
    </div>
  );
};
