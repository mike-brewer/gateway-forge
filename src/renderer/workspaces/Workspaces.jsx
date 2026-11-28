import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Column, Row } from "../common/dom";
import { useStateStore } from "../stores/useStateStore";
import { LayoutController } from "./LayoutController";

const DEFAULT_ARRAY = Object.freeze([0]);
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function getPctFromMouseX(e, containerEl) {
  if (!containerEl) return 50;
  const r = containerEl.getBoundingClientRect();
  const x = e.clientX - r.left;
  return (x / r.width) * 100;
}

function getPctFromMouseY(e, containerEl) {
  if (!containerEl) return 50;
  const r = containerEl.getBoundingClientRect();
  const y = e.clientY - r.top;
  return (y / r.height) * 100;
}

/**
 * rAF throttle:
 * - only runs the latest scheduled fn per animation frame
 * - great for mousemove
 */
function useRafLatest() {
  const rafIdRef = useRef(0);
  const pendingRef = useRef(null);

  const schedule = useCallback((fn) => {
    pendingRef.current = fn;
    if (rafIdRef.current) return;

    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = 0;
      const p = pendingRef.current;
      pendingRef.current = null;
      if (p) p();
    });
  }, []);

  const cancel = useCallback(() => {
    if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
    rafIdRef.current = 0;
    pendingRef.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  return { schedule, cancel };
}

const containerStyle = { flexGrow: 1, overflow: "hidden" };

function getSplitDefaults(splits) {
  return {
    topRowPct: typeof splits?.topRowPct === "number" ? splits.topRowPct : 60,
    bottomRowPct: typeof splits?.bottomRowPct === "number" ? splits.bottomRowPct : 60,
    topPct: typeof splits?.topPct === "number" ? splits.topPct : 50,
  };
}

export default function Workspaces({ colors }) {
  const active = useStateStore((s) => s.state?.activeLayouts || DEFAULT_ARRAY);
  const updateState = useStateStore((s) => s.update);
  const splits = useStateStore((s) => s.state?.layoutSplits) || {};

  const splitsRef = useRef(splits);
  useEffect(() => {
    splitsRef.current = splits;
  }, [splits]);

  const [refreshToken, setRefreshToken] = useState(0);

  // ----- derived layout flags -----
  const hasTopRight = active?.includes(1);
  const hasBottom = active?.includes(2) || active?.includes(3);
  const hasBottomSplit = active?.includes(2) && active?.includes(3);

  // ----- refs for DOM nodes we will manipulate live -----
  const rootRef = useRef(null);
  const topRowRef = useRef(null);
  const bottomRowRef = useRef(null);

  const pane0Ref = useRef(null);
  const pane1Ref = useRef(null);
  const pane2Ref = useRef(null);
  const pane3Ref = useRef(null);

  // live drag values
  const dragRef = useRef({ topRowPct: null, bottomRowPct: null, topPct: null });

  const { schedule, cancel } = useRafLatest();

  // ✅ track any pending commit RAFs so we can cancel on unmount if needed
  const commitRaf1Ref = useRef(0);
  const commitRaf2Ref = useRef(0);

  useEffect(() => {
    return () => {
      if (commitRaf1Ref.current) cancelAnimationFrame(commitRaf1Ref.current);
      if (commitRaf2Ref.current) cancelAnimationFrame(commitRaf2Ref.current);
      commitRaf1Ref.current = 0;
      commitRaf2Ref.current = 0;
    };
  }, []);

  // ----- styles (stable) -----
  const dividerVStyle = useMemo(
    () => ({
      width: 3,
      background: colors?.bg3,
      height: "100%",
      cursor: "ew-resize",
      flex: "0 0 3px",
    }),
    [colors?.bg3]
  );

  const dividerHStyle = useMemo(
    () => ({
      height: 3,
      width: "100%",
      background: colors?.bg3,
      cursor: "ns-resize",
      flex: "0 0 3px",
    }),
    [colors?.bg3]
  );

  // ----- base split values from state -----
  const baseSplits = useMemo(() => getSplitDefaults(splits), [splits]);
  const { topRowPct, bottomRowPct, topPct } = baseSplits;

  // ----- normal render styles -----
  const topRowStyle = useMemo(() => ({
    overflow: "hidden",
    flex: hasBottom ? `0 0 ${topPct}%` : "1 1 auto",
    minHeight: 0,
    transition: "flex 0.25s ease",
  }), [hasBottom, topPct]);

  const bottomRowStyle = useMemo(() => ({
    overflow: "hidden",
    flex: `1 1 ${100 - topPct}%`,
    minHeight: 0,
    transition: "flex 0.25s ease",
  }), [topPct]);

  const layout0Style = useMemo(() => ({
    flex: hasTopRight ? `0 0 calc(${topRowPct}% - 3px)` : "1 1 auto",
    minWidth: 0,
    overflow: "hidden",
    transition: "flex 0.25s ease",
  }), [hasTopRight, topRowPct]);

  const layout1Style = useMemo(() => ({
    flex: `0 0 calc(${100 - topRowPct}% - 3px)`,
    minWidth: 0,
    overflow: "hidden",
    transition: "flex 0.25s ease",
  }), [topRowPct]);

  const layout2Style = useMemo(() => ({
    flex: hasBottomSplit ? `0 0 calc(${bottomRowPct}% - 3px)` : "1 1 auto",
    minWidth: 0,
    overflow: "hidden",
    transition: "flex 0.25s ease",
  }), [hasBottomSplit, bottomRowPct]);

  const layout3Style = useMemo(() => ({
    flex: hasBottomSplit ? `0 0 calc(${100 - bottomRowPct}% - 3px)` : "1 1 auto",
    minWidth: 0,
    overflow: "hidden",
    transition: "flex 0.25s ease",
  }), [hasBottomSplit, bottomRowPct]);

  // Apply styles directly to DOM during dragging (no rerender)
  const applySplitStyles = useCallback(({ which, pct }) => {
    pct = clamp(pct, 5, 95);

    if (which === "topRow") {
      if (pane0Ref.current) pane0Ref.current.style.flex = `0 0 calc(${pct}% - 3px)`;
      if (pane1Ref.current) pane1Ref.current.style.flex = `0 0 calc(${100 - pct}% - 3px)`;
      return;
    }

    if (which === "bottomRow") {
      if (pane2Ref.current) pane2Ref.current.style.flex = `0 0 calc(${pct}% - 3px)`;
      if (pane3Ref.current) pane3Ref.current.style.flex = `0 0 calc(${100 - pct}% - 3px)`;
      return;
    }

    if (which === "rows") {
      if (topRowRef.current) topRowRef.current.style.flex = `0 0 ${pct}%`;
      if (bottomRowRef.current) bottomRowRef.current.style.flex = `1 1 ${100 - pct}%`;
      return;
    }
  }, []);

  const startDrag = useCallback(
    (axis, which) => (e) => {
      e.preventDefault();
      e.stopPropagation();

      // Disable transitions during drag so every pixel is instant
      const paneRefs = [pane0Ref, pane1Ref, pane2Ref, pane3Ref, topRowRef, bottomRowRef];
      paneRefs.forEach(r => { if (r.current) r.current.style.transition = 'none'; });

      const MIN = 5;
      const MAX = 95;

      // seed dragRef from current splits so we can commit all at end
      const cur = getSplitDefaults(splitsRef.current);
      dragRef.current = {
        topRowPct: cur.topRowPct,
        bottomRowPct: cur.bottomRowPct,
        topPct: cur.topPct,
      };

      const onMove = (ev) => {
        schedule(() => {
          if (axis === "x" && which === "topRow") {
            const pct = clamp(getPctFromMouseX(ev, topRowRef.current), MIN, MAX);
            dragRef.current.topRowPct = pct;
            applySplitStyles({ which: "topRow", pct });
            return;
          }

          if (axis === "x" && which === "bottomRow") {
            const pct = clamp(getPctFromMouseX(ev, bottomRowRef.current), MIN, MAX);
            dragRef.current.bottomRowPct = pct;
            applySplitStyles({ which: "bottomRow", pct });
            return;
          }

          if (axis === "y" && which === "rows") {
            const pct = clamp(getPctFromMouseY(ev, rootRef.current), MIN, MAX);
            dragRef.current.topPct = pct;
            applySplitStyles({ which: "rows", pct });
            return;
          }
        });
      };

      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);

        document.body.style.userSelect = "";
        document.body.style.cursor = "";
        cancel();

        // Re-enable transitions now that drag is done
        const paneRefs = [pane0Ref, pane1Ref, pane2Ref, pane3Ref, topRowRef, bottomRowRef];
        paneRefs.forEach(r => { if (r.current) r.current.style.transition = ''; });

        // cancel any pending commit RAFs (if user somehow triggers multiple quickly)
        if (commitRaf1Ref.current) cancelAnimationFrame(commitRaf1Ref.current);
        if (commitRaf2Ref.current) cancelAnimationFrame(commitRaf2Ref.current);
        commitRaf1Ref.current = 0;
        commitRaf2Ref.current = 0;

        const curSplits = splitsRef.current || {};
        const finalSplits = dragRef.current;

        // ✅ Commit in rAF, and clear in a *second* rAF (prevents the 1-frame jump)
        commitRaf1Ref.current = requestAnimationFrame(() => {
          commitRaf1Ref.current = 0;

          updateState({
            layoutSplits: {
              ...curSplits,
              topRowPct: finalSplits.topRowPct,
              bottomRowPct: finalSplits.bottomRowPct,
              topPct: finalSplits.topPct,
            },
          });

          // rAF #2: by now React has typically rendered with the new splits
          commitRaf2Ref.current = requestAnimationFrame(() => {
            commitRaf2Ref.current = 0;
          });

          // re-measure after commit (mouseup only)
          setRefreshToken((t) => t + 1);
        });
      };

      document.body.style.userSelect = "none";
      document.body.style.cursor = axis === "x" ? "ew-resize" : "ns-resize";
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    },
    [schedule, cancel, updateState, applySplitStyles]
  );

  const activeKey = useMemo(() => (Array.isArray(active) ? active.join(",") : ""), [active]);

  useEffect(() => {
    setRefreshToken((t) => t + 1);
  }, [activeKey]);

  return (
    <Column ref={rootRef} style={containerStyle}>
      {/* TOP ROW */}
      <Row ref={topRowRef} style={topRowStyle}>
        <div ref={pane0Ref} style={layout0Style}>
          <LayoutController colors={colors} layoutIndex={0} resizeDeps={[refreshToken, activeKey]} />
        </div>

        {hasTopRight && (
          <>
            <div style={{display: 'flex', flexDirection: 'row', height: '100%', flexShrink: 0, cursor: 'ew-resize'}} onMouseDown={startDrag("x", "topRow")}>
              <div style={{width: 2, height: '100%', background: colors?.bg}} />
              <div style={{width: 2, height: '100%', background: colors?.bg3}} />
              <div style={{width: 2, height: '100%', background: colors?.bg}} />
            </div>


            <div ref={pane1Ref} style={layout1Style}>
              <LayoutController colors={colors} layoutIndex={1} resizeDeps={[refreshToken, activeKey]} />
            </div>
          </>
        )}
      </Row>

      {/* ROW DIVIDER */}
      {hasBottom && (
        <div style={{display: 'flex', flexDirection: 'column', width: '100%', flexShrink: 0, cursor: 'ns-resize'}} onMouseDown={startDrag("y", "rows")}>
          <div style={{height: 2, width: '100%', background: colors?.bg}} />
          <div style={{height: 2, width: '100%', background: colors?.bg3}} />
          <div style={{height: 2, width: '100%', background: colors?.bg}} />
        </div>
      )}

      {/* BOTTOM ROW */}
      {hasBottom && (
        <Row ref={bottomRowRef} style={bottomRowStyle}>
          {active?.includes(2) && (
            <div ref={pane2Ref} style={layout2Style}>
              <LayoutController colors={colors} layoutIndex={2} resizeDeps={[refreshToken, activeKey]} />
            </div>
          )}

          {hasBottomSplit && <>
            <div style={{display: 'flex', flexDirection: 'row', height: '100%', flexShrink: 0, cursor: 'ew-resize'}} onMouseDown={startDrag("x", "bottomRow")}>
              <div style={{width: 2, height: '100%', background: colors?.bg}} />
              <div style={{width: 2, height: '100%', background: colors?.bg3}} />
              <div style={{width: 2, height: '100%', background: colors?.bg}} />
            </div>
          </>}

          {active?.includes(3) && (
            <div ref={pane3Ref} style={layout3Style}>
              <LayoutController colors={colors} layoutIndex={3} resizeDeps={[refreshToken, activeKey]} />
            </div>
          )}
        </Row>
      )}
    </Column>
  );
}
