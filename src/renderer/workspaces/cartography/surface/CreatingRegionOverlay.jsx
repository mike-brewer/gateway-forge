
// ── CreatingRegionOverlay ─────────────────────────────────────────────────────
// Standalone SVG overlay for the in-progress region being drawn.
// Applies the same world transform as MapLayersOverlay via rAF.

import { useEffect, useRef } from "react";

export const CreatingRegionOverlay = ({ creatingRegion, panRef, zoomRef }) => {
  const worldRef = useRef(null);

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

  const points = creatingRegion?.points;

  if (!points || points.length === 0) return null;


  const ptStr = points.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 2, pointerEvents: 'none', overflow: 'hidden' }}>
      <div ref={worldRef} style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', willChange: 'transform' }}>
        <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
          {points.length >= 2 && (
            <polyline
              points={ptStr}
              fill="none"
              stroke="#e74c3c"
              strokeWidth={2}
              strokeDasharray="6 4"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {points.map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={4} fill="#e74c3c" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
      </div>
    </div>
  );
};
