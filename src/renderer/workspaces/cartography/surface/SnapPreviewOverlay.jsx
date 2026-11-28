// SnapPreviewOverlay.jsx
//
// Lightweight overlay that shows a snap-ring indicator while the user is
// placing new points (creating a region or road).  It listens to pointermove
// on the host element, converts the cursor to world coords, and drives two
// small SVG circles imperatively — no React state updates, zero re-renders
// during mouse movement.

import { useEffect, useRef } from "react";
import { buildSnapPoints, findSnap, SNAP_PX } from "./utils/snap";

export const SnapPreviewOverlay = ({ active, mapLayersRef, panRef, zoomRef, hostRef, hiddenLayerIds }) => {
  const worldRef = useRef(null);
  const ringRef  = useRef(null);
  const dotRef   = useRef(null);

  // rAF world-transform sync — keeps the SVG in the same coordinate space as
  // the rest of the overlays, so the indicator dots sit in world space.
  useEffect(() => {
    let raf;
    const sync = () => {
      const el = worldRef.current;
      if (el) {
        const z = zoomRef.current;
        const p = panRef.current;
        el.style.transform = `translate(${p.x}px, ${p.y}px) scale(${z})`;
      }
      raf = requestAnimationFrame(sync);
    };
    raf = requestAnimationFrame(sync);
    return () => cancelAnimationFrame(raf);
  }, [panRef, zoomRef]);

  // Pointer-move listener — hide ring when inactive
  useEffect(() => {
    const hide = () => {
      ringRef.current?.setAttribute('display', 'none');
      dotRef.current?.setAttribute('display', 'none');
    };

    if (!active) { hide(); return; }

    const host = hostRef?.current;
    if (!host) return;

    const onMove = (e) => {
      const rect  = host.getBoundingClientRect();
      const wx    = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
      const wy    = (e.clientY - rect.top  - panRef.current.y) / zoomRef.current;
      const snap  = findSnap(
        buildSnapPoints(mapLayersRef?.current ?? [], null, hiddenLayerIds),
        wx, wy,
        SNAP_PX / zoomRef.current,
      );
      const ring = ringRef.current;
      const dot  = dotRef.current;
      if (!ring || !dot) return;
      if (snap) {
        ring.setAttribute('cx', snap.x); ring.setAttribute('cy', snap.y); ring.setAttribute('display', 'block');
        dot.setAttribute('cx', snap.x);  dot.setAttribute('cy', snap.y);  dot.setAttribute('display', 'block');
      } else {
        hide();
      }
    };

    host.addEventListener('pointermove', onMove);
    return () => { host.removeEventListener('pointermove', onMove); hide(); };
  }, [active, hostRef, mapLayersRef, panRef, zoomRef]);

  // Always render the SVG structure so the refs are live; visibility is
  // toggled imperatively by the pointermove handler above.
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 2, pointerEvents: 'none', overflow: 'hidden' }}>
      <div
        ref={worldRef}
        style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', willChange: 'transform' }}
      >
        <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}>
          {/* Outer glow ring */}
          <circle
            ref={ringRef}
            r={9}
            fill="none"
            stroke="#00e5ff"
            strokeWidth={2.5}
            strokeOpacity={0.9}
            vectorEffect="non-scaling-stroke"
            display="none"
          />
          {/* Inner dot */}
          <circle
            ref={dotRef}
            r={3}
            fill="#00e5ff"
            fillOpacity={0.85}
            vectorEffect="non-scaling-stroke"
            display="none"
          />
        </svg>
      </div>
    </div>
  );
};
