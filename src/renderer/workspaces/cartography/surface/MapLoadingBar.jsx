// src/renderer/workspaces/cartography/surface/MapLoadingBar.jsx
//
// Floating loading indicator for the cartography surface.
// Shows an animated progress bar when tiles / textures are being fetched,
// then fades out smoothly once everything has loaded.

import { useEffect, useRef, useState } from "react";

const BAR_HEIGHT  = 3;
const FADE_DELAY  = 600;   // ms to wait at 100 % before fading out
const FADE_MS     = 400;   // fade-out duration
const POLL_MS     = 100;   // how often we read the inflight ref

export const MapLoadingBar = ({ loadingProgressRef, colors }) => {
  const [inflight, setInflight] = useState(0);
  const [proceduralBusy, setProceduralBusy] = useState(0);
  const [visible, setVisible]   = useState(true);   // visible immediately on mount
  const peakRef    = useRef(0);
  const fadeTimer  = useRef(null);
  const initialTimer = useRef(null);
  const everLoadedRef = useRef(false);  // true once we've seen inflight > 0

  // Poll the mutable ref on an interval (avoids re-rendering 60 fps)
  useEffect(() => {
    const id = setInterval(() => {
      const progress = loadingProgressRef.current;
      if (typeof progress === 'number') {
        setInflight(progress);
        setProceduralBusy(0);
        return;
      }
      const network = Number(progress?.fetchInflight ?? 0);
      const terrain = Number(progress?.proceduralBusy ?? 0);
      setInflight(network);
      setProceduralBusy(terrain);
    }, POLL_MS);
    return () => clearInterval(id);
  }, [loadingProgressRef]);

  const totalBusy = inflight + proceduralBusy;

  // If nothing ever starts loading, fade out after a short grace period
  useEffect(() => {
    initialTimer.current = setTimeout(() => {
      if (!everLoadedRef.current) {
        setVisible(false);
      }
    }, FADE_DELAY + 400);
    return () => clearTimeout(initialTimer.current);
  }, []);

  // Track peak inflight count for progress calculation & control visibility
  useEffect(() => {
    if (totalBusy > 0) {
      if (totalBusy > peakRef.current) peakRef.current = totalBusy;
      everLoadedRef.current = true;
      clearTimeout(initialTimer.current);
      setVisible(true);
      clearTimeout(fadeTimer.current);
    } else if (everLoadedRef.current) {
      // All done — hold briefly at 100 %, then fade out
      fadeTimer.current = setTimeout(() => {
        setVisible(false);
        // Reset peak after fade so the next loading cycle starts fresh
        setTimeout(() => { peakRef.current = 0; }, FADE_MS);
      }, FADE_DELAY);
    }
    return () => clearTimeout(fadeTimer.current);
  }, [totalBusy]);

  const peak     = peakRef.current || 1;
  const loaded   = Math.max(0, peak - totalBusy);
  // When nothing has loaded yet, show 0; once loading completes show full progress
  const progress = !everLoadedRef.current && peakRef.current === 0 ? 0 : Math.min(1, loaded / peak);

  const accentColor = colors?.accent ?? '#5b9bd5';

  return (
    <div
      style={{
        position: 'absolute',
        bottom: 10,
        left: 10,
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '5px 14px',
        borderRadius: 6,
        background: colors?.bg2 ?? 'rgba(30,30,30,0.85)',
        backdropFilter: 'blur(6px)',
        boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
        opacity: visible ? 1 : 0,
        transition: `opacity ${FADE_MS}ms ease`,
        pointerEvents: 'none',
        userSelect: 'none',
      }}
    >
      <span style={{ fontSize: '0.72em', color: colors?.text2 ?? '#aaa', whiteSpace: 'nowrap' }}>
        {totalBusy > 0
          ? (proceduralBusy > 0 ? 'Generating terrain...' : 'Loading...')
          : (everLoadedRef.current ? 'Loaded' : 'Loading...')}
      </span>
      <div
        style={{
          width: 120,
          height: BAR_HEIGHT,
          borderRadius: BAR_HEIGHT / 2,
          background: colors?.bg3 ?? 'rgba(255,255,255,0.08)',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            height: '100%',
            width: `${progress * 100}%`,
            borderRadius: BAR_HEIGHT / 2,
            background: accentColor,
            transition: 'width 150ms ease-out',
          }}
        />
      </div>
    </div>
  );
};
