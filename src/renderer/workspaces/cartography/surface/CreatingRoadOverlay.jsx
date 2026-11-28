// CreatingRoadOverlay.jsx
//
// Standalone SVG overlay for the in-progress road/path being drawn.
// Mirrors CreatingRegionOverlay but renders an open polyline (not a polygon).

import { useEffect, useRef } from "react";
import { pointsToSmoothPath } from "./utils/draw";

export const CreatingRoadOverlay = ({ creatingRoad, panRef, zoomRef }) => {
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

  const points = creatingRoad?.points;
  if (!points || points.length === 0) return null;

  const smoothD = pointsToSmoothPath(points);

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 2, pointerEvents: 'none', overflow: 'hidden' }}>
      <div ref={worldRef} style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', willChange: 'transform' }}>
        <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
          {points.length >= 2 && (
            <path
              d={smoothD}
              fill="none"
              stroke="#f39c12"
              strokeWidth={3}
              strokeDasharray="8 5"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {points.map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={4} fill="#f39c12" stroke="#fff" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
      </div>
    </div>
  );
};
