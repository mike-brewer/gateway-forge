
import React, { useEffect, useMemo, useRef } from "react";
import * as PIXI from "pixi.js";
import {
  forceSimulation,
  forceManyBody,
  forceLink,
  forceCenter,
  forceCollide,
  forceX,
  forceY
} from "d3-force";
import { useGetEntityColor, useGetRelationColor } from "../../utils/hooks/useColorManagement";
import { useMenuStore } from "../../stores/useMenuStore";
import { useRelationsStore } from "../../stores/useRelationsStore";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useStateStore } from "../../stores/useStateStore";
import { isDescendant } from "../../utils/helpers";

const LABEL_ADAPTIVE_ZOOM_THRESHOLD = 0.85;
const MIN_ZOOM_SCALE = 0.2;
const MIN_LABEL_SCREEN_PX = 3.5;
const MAX_LABEL_SCREEN_SCALE = 2.6;
const MIN_LABEL_SCREEN_SCALE = 0.08;
const NODE_PRIORITY_EXPONENT = 0.65;
const NODE_RADIUS_MIN_SCALE = 0.5;
const NODE_RADIUS_MAX_SCALE = 2.2; // max multiple of base radius
const NODE_RADIUS_LOGISTIC_K = 0.7; // growth rate
const NODE_RADIUS_LOGISTIC_X0 = 4; // midpoint (connections)

/**
 * ForceGraphPixi
 *
 * Props:
 * - nodes: [{ id: string, ... }]
 * - links: [{ source: string|nodeObj, target: string|nodeObj, ... }]
 * - nodeRadius?: number (default 6)
 * - linkDistance?: number (default 60)
 * - chargeStrength?: number (default -120)
 * - collidePadding?: number (default 1)
 * - onNodeClick?: (node) => void
 */
export function ForceGraph2D({
  nodes,
  links,
  colors,
  nodeRadius = 6,
  linkDistance = 70,
  chargeStrength = -100,
  collidePadding = 1,
  onNodeClick,
  fontFamily,
  entityId,
  relationType = 'contains'
}) {
  const hostRef = useRef(null);
  const [dimensions, setDimensions] = React.useState({ width: 900, height: 600 });
    const [pendingNodePositionsVersion, setPendingNodePositionsVersion] = React.useState(0);

  const simRef = useRef(null);
  const appRef = useRef(null);

  // Pixi scene refs
  const stageRootRef = useRef(null); // root container for pan/zoom
  const edgesGfxRef = useRef(null);
  const parentEdgesGfxRef = useRef(null);
  const nodesGfxRef = useRef(null);
  const labelsContainerRef = useRef(null);

  // Cached label map — avoids recreating PIXI.Text every frame
  const labelCacheRef = useRef(new Map()); // nodeId → PIXI.Text

  // Spatial grid for fast node picking
  const spatialGridRef = useRef(null);

  // Interaction refs
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0, sx: 0, sy: 0 });
  const zoomRef = useRef(1);
  const draggingNodeRef = useRef(null);
  const hoveredNodeRef = useRef(null);
  const hoveredLinkRef = useRef(null);
  const renderDirtyRef = useRef(true); // gates redundant renders

  const renderRef = useRef(null);
  const entityIdRef = useRef(entityId);
  const focusSetRef = useRef({ focusNodeIds: new Set(), focusLinkIndices: new Set() });
  const dimensionsRef = useRef({ width: 900, height: 600 });
  const pendingCameraFocusRef = useRef(false);
  const relTypeRef = useRef(relationType);
  const connectingRef = useRef({ active: false, sourceNode: null, mouseLocal: { x: 0, y: 0 } });
  const keyDownHandlerRef = useRef(null);
  const linkCopiesRef = useRef([]);
  const nodeCopiesRef = useRef([]);
  const nodeMapRef = useRef(new Map());
  const pendingNodePositionsRef = useRef(new Map()); // entityId → {x,y} in sim-local space

  const getEntityColor = useGetEntityColor(colors);
  const getRelationColor = useGetRelationColor(colors);

  // Callback refs — keep main PIXI effect stable so it never re-runs
  // just because these function references changed.
  const onNodeClickRef = useRef(onNodeClick);
  const getEntityColorRef = useRef(getEntityColor);
  const getRelationColorRef = useRef(getRelationColor);
  const fontFamilyRef = useRef(fontFamily);
  const colorsRef = useRef(colors);
  onNodeClickRef.current = onNodeClick;
  getEntityColorRef.current = getEntityColor;
  getRelationColorRef.current = getRelationColor;
  fontFamilyRef.current = fontFamily;
  colorsRef.current = colors;
  relTypeRef.current = relationType;

  // Observe container size changes
  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setDimensions({ width, height });
        }
      }
    });

    resizeObserver.observe(container);
    return () => resizeObserver.disconnect();
  }, []);

  const { width, height } = dimensions;
  dimensionsRef.current = { width, height };

  // Split into two memos so link-only changes never cause a full PIXI/sim reset.
  // nodesData is the stable identity that drives the main effect.
  const nodesData = useMemo(() => {
    const nodeMap = new Map();
    const nodeCopies = (nodes || []).map((n) => {
      const copy = { ...n };
      // Use pendingNodePositionsRef if available (for new nodes created via connect flow)
      const pendingPos = pendingNodePositionsRef.current.get(copy.id);
      if (pendingPos) {
        copy.x = pendingPos.x;
        copy.y = pendingPos.y;
        copy.fx = pendingPos.x;
        copy.fy = pendingPos.y;
        pendingNodePositionsRef.current.delete(copy.id);
      } else {
        copy.x = Number.isFinite(n.x) ? n.x : (Math.random() - 0.5) * 600;
        copy.y = Number.isFinite(n.y) ? n.y : (Math.random() - 0.5) * 600;
      }
      nodeMap.set(copy.id, copy);
      return copy;
    });
    return { nodeCopies, nodeMap };
  }, [nodes, pendingNodePositionsVersion]);

  const linksData = useMemo(() => {
    const { nodeMap } = nodesData;
    return (links || [])
      .map((l) => ({
        ...l,
        source: typeof l.source === "object" ? (l.source.id ?? l.source) : l.source,
        target: typeof l.target === "object" ? (l.target.id ?? l.target) : l.target,
      }))
      .filter((l) => nodeMap.has(l.source) && nodeMap.has(l.target));
  }, [links, nodesData]);

  const connectivityById = useMemo(() => {
    const degreeById = new Map();

    for (const node of nodesData.nodeCopies) {
      degreeById.set(node.id, 0);
    }

    for (const link of linksData) {
      degreeById.set(link.source, (degreeById.get(link.source) || 0) + 1);
      degreeById.set(link.target, (degreeById.get(link.target) || 0) + 1);
    }

    let maxDegree = 0;
    for (const degree of degreeById.values()) {
      if (degree > maxDegree) maxDegree = degree;
    }

    const priorityById = new Map();
    for (const [id, degree] of degreeById) {
      priorityById.set(id, maxDegree > 0 ? degree / maxDegree : 0);
    }

    return { degreeById, priorityById };
  }, [linksData, nodesData]);

  // Keep linkCopiesRef in sync — only updated inside effects, not on every render.
  // (Assigning here would overwrite d3-mutated refs before render sees them.)

  // Refs that always hold the latest nodesData/linksData so the async PIXI
  // init can read the up-to-date values even if data arrived during `await`.
  const nodesDataRef = useRef(nodesData);
  nodesDataRef.current = nodesData;
  const linksDataRef = useRef(linksData);
  linksDataRef.current = linksData;
  const connectivityByIdRef = useRef(connectivityById);
  connectivityByIdRef.current = connectivityById;

  // Handle resize separately
  useEffect(() => {
    const app = appRef.current;
    const root = stageRootRef.current;
    if (!app || !root) return;

    // Resize canvas
    app.renderer.resize(width, height);
    
    // Update hit area
    if (app.stage.hitArea) {
      app.stage.hitArea = new PIXI.Rectangle(0, 0, width, height);
    }
    
    // Update root position to stay centered
    root.position.set(width / 2, height / 2);
  }, [width, height]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    // --- PIXI APP ---
    const app = new PIXI.Application();
    appRef.current = app;

    let destroyed = false;

    (async () => {
      // Read actual container size at init time so the canvas fills the host
      // immediately — don't rely on the ResizeObserver firing asynchronously.
      const initW = host.offsetWidth || dimensionsRef.current.width;
      const initH = host.offsetHeight || dimensionsRef.current.height;
      dimensionsRef.current = { width: initW, height: initH };

      await app.init({
        width: initW,
        height: initH,
        backgroundAlpha: 0,
        antialias: true,
        autoDensity: true,
        resolution: window.devicePixelRatio || 1
      });
      if (destroyed) return;

      host.innerHTML = "";
      host.appendChild(app.canvas);

      // Root container for pan/zoom
      const root = new PIXI.Container();
      stageRootRef.current = root;
      app.stage.addChild(root);

      // Graphics layers
      const parentEdgesGfx = new PIXI.Graphics(); // synthetic parent links — rendered behind real edges
      const edgesGfx = new PIXI.Graphics();
      const nodesGfx = new PIXI.Graphics();
      const labelsContainer = new PIXI.Container();
      parentEdgesGfxRef.current = parentEdgesGfx;
      edgesGfxRef.current = edgesGfx;
      nodesGfxRef.current = nodesGfx;
      labelsContainerRef.current = labelsContainer;

      root.addChild(parentEdgesGfx);
      root.addChild(edgesGfx);
      root.addChild(nodesGfx);
      root.addChild(labelsContainer);

      // Set initial transform (center-ish)
      root.position.set(initW / 2, initH / 2);
      root.scale.set(zoomRef.current);

      // Enable interaction on canvas
      app.stage.eventMode = "static";
      app.stage.hitArea = new PIXI.Rectangle(0, 0, initW, initH);

      // Pan: drag background
      app.stage.on("pointerdown", (e) => {
        // If we clicked a node we’ll handle in node picking logic below.
        // Otherwise start panning.
        if (draggingNodeRef.current) return;        if (connectingRef.current.active) return; // connect mode uses pointerup to finalize
        isPanningRef.current = true;
        const pos = e.global;
        panStartRef.current = {
          x: pos.x,
          y: pos.y,
          sx: root.position.x,
          sy: root.position.y
        };
      });

      app.stage.on("pointerup", () => {
        isPanningRef.current = false;
      });

      app.stage.on("pointerupoutside", () => {
        isPanningRef.current = false;
      });

      app.stage.on("pointermove", (e) => {
        // Track mouse position for the connect ghost line
        if (connectingRef.current.active) {
          const p = root.toLocal(e.global);
          connectingRef.current.mouseLocal = { x: p.x, y: p.y };
          renderDirtyRef.current = true;
          render();
        }

        if (isPanningRef.current) {
          const pos = e.global;
          const dx = pos.x - panStartRef.current.x;
          const dy = pos.y - panStartRef.current.y;
          root.position.set(panStartRef.current.sx + dx, panStartRef.current.sy + dy);
          // Re-render so viewport culling updates in real-time during pan
          render();
        }

        // Always update hover state and cursor (skip while dragging a node)
        if (!draggingNodeRef.current) {
          const hoveredNode = pickNode(e.global);
          const hoveredLink = !hoveredNode && !connectingRef.current.active ? pickLink(e.global) : null;
          const hoverChanged = hoveredNode !== hoveredNodeRef.current || hoveredLink !== hoveredLinkRef.current;
          if (hoverChanged) {
            hoveredNodeRef.current = hoveredNode;
            hoveredLinkRef.current = hoveredLink;
            if (!connectingRef.current.active) {
              app.canvas.style.cursor = (hoveredNode || hoveredLink) ? "pointer" : "default";
            }
            renderDirtyRef.current = true;
            render();
          }
        }
      });

      // Zoom: wheel
      // Pixi doesn't provide wheel events; attach to canvas
      const onWheel = (ev) => {
        ev.preventDefault();
        const root = stageRootRef.current;
        if (!root) return;

        // Zoom around cursor
        const scaleFactor = Math.exp(-ev.deltaY * 0.0015);
        const oldScale = zoomRef.current;
        const newScale = clamp(oldScale * scaleFactor, 0.2, 5);

        if (newScale === oldScale) return;

        // Convert cursor to root local coords before/after to keep anchored
        const rect = app.canvas.getBoundingClientRect();
        const cursor = new PIXI.Point(ev.clientX - rect.left, ev.clientY - rect.top);

        const before = root.toLocal(cursor);
        zoomRef.current = newScale;
        root.scale.set(newScale);
        const after = root.toLocal(cursor);

        // Adjust position so "before" stays under cursor
        const dx = (after.x - before.x) * newScale;
        const dy = (after.y - before.y) * newScale;
        root.position.x += dx;
        root.position.y += dy;

        renderDirtyRef.current = true;
        render();
      };

      app.canvas.addEventListener("wheel", onWheel, { passive: false });

      // Cleanup wheel handler on destroy
      app.ticker.add(() => {
        // nothing here; render updates are driven by sim ticks
      });

      // --- D3 FORCE SIM ---
      // Read from refs so we always get the latest data, even if entities
      // loaded while we were awaiting app.init().
      const { nodeCopies: initialNodeCopies, nodeMap: initialNodeById } = nodesDataRef.current;
      // Seed live-node refs — the node-update effect keeps these current on adds/removes
      nodeCopiesRef.current = initialNodeCopies;
      nodeMapRef.current = initialNodeById;
      // Seed the ref with the initial links so render() has them from frame 1
      linkCopiesRef.current = linksDataRef.current;

      const sim = forceSimulation(nodeCopiesRef.current)
        .force("charge", forceManyBody().strength(chargeStrength))
        .force(
          "link",
          forceLink(linkCopiesRef.current)
            .id((d) => d.id)
            .distance(linkDistance)
            .strength(0.15)
        )
          .force("collide", forceCollide((node) => getNodeBaseRadius(node, nodeRadius, connectivityByIdRef.current.degreeById) + collidePadding))
        .force("center", forceCenter(0, 0))
        .force("x", forceX(0).strength(0.05))
        .force("y", forceY(0).strength(0.05))
        .alpha(1)
        .alphaDecay(0.01)
        .alphaMin(0.002)
        .velocityDecay(0.2);

      simRef.current = sim;

      // ── Spatial grid for O(1) node picking ─────────────────────────
      const GRID_CELL = 60; // cell size in sim-local units
      const buildSpatialGrid = () => {
        const grid = new Map();
        for (const n of nodeCopiesRef.current) {
          const cx = Math.floor((n.x || 0) / GRID_CELL);
          const cy = Math.floor((n.y || 0) / GRID_CELL);
          const key = `${cx},${cy}`;
          let cell = grid.get(key);
          if (!cell) { cell = []; grid.set(key, cell); }
          cell.push(n);
        }
        spatialGridRef.current = grid;
      };

      const pickNode = (globalPoint) => {
        const root = stageRootRef.current;
        if (!root) return null;
        const p = root.toLocal(globalPoint);
        const r = nodeRadius + 4;
        const r2 = r * r;

        const grid = spatialGridRef.current;
        if (!grid) {
          // fallback linear scan
          let best = null, bestD2 = r2;
          for (const n of nodeCopiesRef.current) {
            const dx = p.x - (n.x || 0), dy = p.y - (n.y || 0);
            const d2 = dx * dx + dy * dy;
            if (d2 <= bestD2) { best = n; bestD2 = d2; }
          }
          return best;
        }

        // Check this cell + 8 neighbors
        const cx = Math.floor(p.x / GRID_CELL);
        const cy = Math.floor(p.y / GRID_CELL);
        let best = null, bestD2 = r2;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const cell = grid.get(`${cx + dx},${cy + dy}`);
            if (!cell) continue;
            for (const n of cell) {
              const ddx = p.x - (n.x || 0), ddy = p.y - (n.y || 0);
              const d2 = ddx * ddx + ddy * ddy;
              if (d2 <= bestD2) { best = n; bestD2 = d2; }
            }
          }
        }
        return best;
      };

      // Link picking: point-to-segment distance test in root-local coordinates.
      const LINK_HIT_RADIUS = 6;
      const pickLink = (globalPoint) => {
        const root = stageRootRef.current;
        if (!root) return null;
        const p = root.toLocal(globalPoint);
        let bestLink = null;
        let bestDist = LINK_HIT_RADIUS;
        linkCopiesRef.current.forEach((l) => {
          if (l._synthetic) return; // parent-document links are not interactive
          const sourceId = typeof l.source === "object" ? (l.source.id ?? l.source) : l.source;
          const targetId = typeof l.target === "object" ? (l.target.id ?? l.target) : l.target;
          const s = nodeMapRef.current.get(sourceId);
          const t = nodeMapRef.current.get(targetId);
          if (!s || !t) return;
          const ax = s.x || 0, ay = s.y || 0;
          const bx = t.x || 0, by = t.y || 0;
          const abx = bx - ax, aby = by - ay;
          const lenSq = abx * abx + aby * aby;
          if (lenSq === 0) return;
          const tt = Math.max(0, Math.min(1, ((p.x - ax) * abx + (p.y - ay) * aby) / lenSq));
          const cx = ax + tt * abx, cy = ay + tt * aby;
          const dist = Math.sqrt((p.x - cx) ** 2 + (p.y - cy) ** 2);
          if (dist < bestDist) {
            bestDist = dist;
            bestLink = l;
          }
        });
        return bestLink;
      };
      const onContextMenu = (ev) => {
        ev.preventDefault();
        const rect = app.canvas.getBoundingClientRect();
        const globalPoint = new PIXI.Point(ev.clientX - rect.left, ev.clientY - rect.top);
        const node = pickNode(globalPoint);

        if (!node) {
          // Check for a link hit before falling through to background actions
          const link = !connectingRef.current.active ? pickLink(globalPoint) : null;
          if (link) {
            const relation = useRelationsStore.getState().byId[link.id];
            useMenuStore.getState().openRoot('network-link-menu', {
              type: 'custom-menu',
              position: { x: ev.clientX, y: ev.clientY },
              sections: [
                {
                  bottomBorder: true,
                  options: [
                    {
                      label: 'Properties',
                      icon: 'info',
                      action: () => {
                        useStateStore.getState().update({ openedId: link.id });
                        useMenuStore.getState().closeGroup('network-link-menu');
                      }
                    }
                  ]
                },
                {
                  options: [
                    {
                      label: 'Delete',
                      icon: 'delete',
                      color: colorsRef.current?.red,
                      action: () => {
                        useMenuStore.getState().closeGroup('network-link-menu');
                        if (relation) {
                          useMenuStore.getState().openRoot('delete-relation-menu', {
                            type: 'delete-relation-menu',
                            position: { x: ev.clientX, y: ev.clientY },
                            relation,
                          });
                        }
                      }
                    }
                  ]
                }
              ]
            });
            return;
          }

          if (connectingRef.current.active) {
            // Right-click background while connecting → cancel
            connectingRef.current = { active: false, sourceNode: null, mouseLocal: { x: 0, y: 0 } };
            if (appRef.current) appRef.current.canvas.style.cursor = 'default';
            renderRef.current?.();
          } else {
            // Background right-click (idle) → open entity-create
            useMenuStore.getState().openRoot('entity-create', {
              type: 'entity-create',
              position: { x: ev.clientX, y: ev.clientY },
              noCalendar: true,
            });
          }
          return;
        }

        const entity = useEntitiesStore.getState().byId[node.id];
        const openMenu = useMenuStore.getState().openRoot;

        openMenu('network-node-menu', {
          type: 'custom-menu',
          position: { x: ev.clientX, y: ev.clientY },
          sections: [
            {
              bottomBorder: true,
              options: [
                {
                  label: 'Properties',
                  icon: 'info',
                  action: () => {
                    useStateStore.getState().update({ openedId: node.id });
                    useMenuStore.getState().closeGroup('network-node-menu');
                  }
                }
              ]
            },
            {
              bottomBorder: true,
              options: [
                {
                  label: 'Connect',
                  icon: 'link',
                  action: () => {
                    // Release any drag state that the right-click may have pinned
                    const pinned = draggingNodeRef.current;
                    if (pinned) {
                      pinned.fx = null;
                      pinned.fy = null;
                      draggingNodeRef.current = null;
                      sim.alphaTarget(0);
                    }
                    // Also unpin the source node itself in case it was pinned
                    node.fx = null;
                    node.fy = null;

                    connectingRef.current = {
                      active: true,
                      sourceNode: node,
                      mouseLocal: { x: node.x || 0, y: node.y || 0 }
                    };
                    useMenuStore.getState().closeGroup('network-node-menu');
                    if (appRef.current) appRef.current.canvas.style.cursor = 'crosshair';
                    renderRef.current?.();
                  }
                }
              ]
            },
            {
              options: [
                {
                  label: 'Delete',
                  icon: 'delete',
                  color: colorsRef.current?.red,
                  action: () => {
                    useMenuStore.getState().closeGroup('network-node-menu');
                    if (entity) {
                      useMenuStore.getState().openRoot('delete-entity-menu', {
                        type: 'delete-entity-menu',
                        position: { x: ev.clientX, y: ev.clientY },
                        entity,
                      });
                    }
                  }
                }
              ]
            }
          ]
        });
      };

      app.canvas.addEventListener('contextmenu', onContextMenu);

      // ESC cancels connect mode
      const onKeyDown = (ev) => {
        if (ev.key === 'Escape' && connectingRef.current.active) {
          connectingRef.current = { active: false, sourceNode: null, mouseLocal: { x: 0, y: 0 } };
          if (appRef.current) appRef.current.canvas.style.cursor = 'default';
          renderRef.current?.();
        }
      };
      window.addEventListener('keydown', onKeyDown);
      keyDownHandlerRef.current = onKeyDown;

      let clickCandidate = null;
      let didMove = false;

      app.stage.on("pointerdown", (e) => {
        if (connectingRef.current.active) return; // connect mode finalizes on pointerup
        if (e.button !== 0) return; // ignore right-click / middle-click

        const n = pickNode(e.global);
        if (!n) return;

        // Start dragging node
        draggingNodeRef.current = n;
        clickCandidate = n;
        didMove = false;

        // Pin it while dragging
        n.fx = n.x;
        n.fy = n.y;

        // Reheat sim for responsiveness
        sim.alphaTarget(0.2).restart();

        // Stop pan from starting
        isPanningRef.current = false;
        app.canvas.style.cursor = "grabbing";
      });

      app.stage.on("pointermove", (e) => {
        const n = draggingNodeRef.current;
        if (!n) return;

        const root = stageRootRef.current;
        if (!root) return;
        const p = root.toLocal(e.global);

        const nx = p.x;
        const ny = p.y;

        // detect movement for click vs drag
        if (clickCandidate) {
          const dx = (n.fx ?? n.x) - nx;
          const dy = (n.fy ?? n.y) - ny;
          if (dx * dx + dy * dy > 4) didMove = true;
        }

        n.fx = nx;
        n.fy = ny;
      });

      app.stage.on("pointerup", (e) => {
        // Connect mode: finalize or cancel
        if (connectingRef.current.active) {
          const targetNode = pickNode(e.global);
          const sourceNode = connectingRef.current.sourceNode;

          if (targetNode && targetNode !== sourceNode) {
            // Connect to an existing node
            const relType = relTypeRef.current || 'contains';
            if (relType === 'contains') {
              const rsState = useRelationsStore.getState();
              if (isDescendant(targetNode.id, sourceNode.id, rsState.byTypeBySource?.contains, rsState.byId)) {
                console.warn('[ForceGraph2D] Blocked: creating this contains edge would form a circular loop', { source: sourceNode.id, target: targetNode.id });
                connectingRef.current = { active: false, sourceNode: null, mouseLocal: { x: 0, y: 0 } };
                app.canvas.style.cursor = hoveredNodeRef.current ? 'pointer' : 'default';
                render();
                return;
              }
            }
            useRelationsStore.getState().create({
              type: relType,
              source: sourceNode.id,
              target: targetNode.id,
            });
            connectingRef.current = { active: false, sourceNode: null, mouseLocal: { x: 0, y: 0 } };
            app.canvas.style.cursor = hoveredNodeRef.current ? 'pointer' : 'default';
            render();
          } else if (!targetNode) {
            // Left-click on background → create a new entity and connect to it
            const canvasRect = app.canvas.getBoundingClientRect();
            const screenX = canvasRect.left + e.global.x;
            const screenY = canvasRect.top + e.global.y;
            const spawnLocal = root.toLocal(e.global); // sim-space spawn position
            const capturedSource = sourceNode;
            connectingRef.current = { active: false, sourceNode: null, mouseLocal: { x: 0, y: 0 } };
            app.canvas.style.cursor = 'default';
            render();
            useMenuStore.getState().openRoot('entity-create', {
              type: 'entity-create',
              position: { x: screenX, y: screenY },
              noCalendar: true,
              onCreateEntity: async (newEnt) => {
                if (!newEnt?.id) return;
                // Record the desired spawn position so the node-update effect places it here
                pendingNodePositionsRef.current.set(newEnt.id, { x: spawnLocal.x, y: spawnLocal.y });
                setPendingNodePositionsVersion(v => v + 1);
                const relType = relTypeRef.current || 'contains';
                if (relType === 'contains') {
                  const rsState = useRelationsStore.getState();
                  if (isDescendant(newEnt.id, capturedSource.id, rsState.byTypeBySource?.contains, rsState.byId)) {
                    console.warn('[ForceGraph2D] Blocked: creating this contains edge would form a circular loop', { source: capturedSource.id, target: newEnt.id });
                    return;
                  }
                }
                await useRelationsStore.getState().create({
                  type: relType,
                  source: capturedSource.id,
                  target: newEnt.id,
                });
              },
            });
          } else {
            // Clicked the source node itself — cancel
            connectingRef.current = { active: false, sourceNode: null, mouseLocal: { x: 0, y: 0 } };
            app.canvas.style.cursor = hoveredNodeRef.current ? 'pointer' : 'default';
            render();
          }
          return;
        }

        const n = draggingNodeRef.current;
        if (!n) return;

        // Release
        n.fx = null;
        n.fy = null;
        draggingNodeRef.current = null;

        // cool down
        sim.alphaTarget(0);

        // Restore cursor after drag
        app.canvas.style.cursor = hoveredNodeRef.current ? "pointer" : "default";

        // click behavior
        if (clickCandidate && !didMove && typeof onNodeClickRef.current === "function") {
          onNodeClickRef.current(clickCandidate);
        }
        clickCandidate = null;
      });

      // Rendering on sim ticks
      const render = () => {
        const edges = edgesGfxRef.current;
        const parentEdges = parentEdgesGfxRef.current;
        const nodesGfx = nodesGfxRef.current;
        const labelsContainer = labelsContainerRef.current;
        if (!edges || !parentEdges || !nodesGfx || !labelsContainer) return;

        // Rebuild spatial grid for picking (cheap — 100-500 nodes is <1ms)
        buildSpatialGrid();

        // Clear graphics (labels are cached — managed below)
        parentEdges.clear();
        edges.clear();
        nodesGfx.clear();

        // ── Viewport culling ─────────────────────────────────────────
        // Compute the visible rectangle in sim-local coordinates.
        // Nodes and edges outside this rect skip rendering, but the
        // simulation still runs on every node so positions stay correct.
        const _root = stageRootRef.current;
        const _scale = zoomRef.current || 1;
        const { width: _w, height: _h } = dimensionsRef.current;
        const _px = _root ? _root.position.x : _w / 2;
        const _py = _root ? _root.position.y : _h / 2;
        // Screen (0,0)→(w,h) mapped to sim-local via inverse of root transform
        const CULL_PAD = 80 / _scale; // generous padding in sim-local units (labels, glow)
        const vpLeft   = (0 - _px) / _scale - CULL_PAD;
        const vpRight  = (_w - _px) / _scale + CULL_PAD;
        const vpTop    = (0 - _py) / _scale - CULL_PAD;
        const vpBottom = (_h - _py) / _scale + CULL_PAD;

        // Fast AABB-in-viewport test for a point
        const isPointVisible = (x, y) =>
          x >= vpLeft && x <= vpRight && y >= vpTop && y <= vpBottom;

        // AABB overlap test for an edge segment (bounding box of endpoints)
        const isSegmentVisible = (x1, y1, x2, y2) => {
          const minX = x1 < x2 ? x1 : x2;
          const maxX = x1 > x2 ? x1 : x2;
          const minY = y1 < y2 ? y1 : y2;
          const maxY = y1 > y2 ? y1 : y2;
          return maxX >= vpLeft && minX <= vpRight && maxY >= vpTop && minY <= vpBottom;
        };

        // Draw edges
        // (in root-local coords, so use node x/y)
        const hasFocus = !!entityIdRef.current;
        const { focusNodeIds, focusLinkIndices } = focusSetRef.current;

        const ARROW_LEN = 7;
        const ARROW_WIDTH = 6;

        linkCopiesRef.current.forEach((l, i) => {
          // Resolve source/target by ID — works whether d3 has mutated the
          // objects yet or not, and always returns the live nodeCopy with
          // up-to-date x/y from the simulation.
          const sourceId = typeof l.source === "object" ? (l.source.id ?? l.source) : l.source;
          const targetId = typeof l.target === "object" ? (l.target.id ?? l.target) : l.target;
          const s = nodeMapRef.current.get(sourceId);
          const t = nodeMapRef.current.get(targetId);
          if (!s || !t) return;

          const sx = s.x || 0, sy = s.y || 0;
          const tx = t.x || 0, ty = t.y || 0;

          // Viewport culling — skip edges entirely outside the visible area
          if (!isSegmentVisible(sx, sy, tx, ty)) return;

          const dx = tx - sx, dy = ty - sy;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist === 0) return;

          const ux = dx / dist, uy = dy / dist; // unit vector source→target
          const px = -uy, py = ux;              // perpendicular

          // Synthetic parent-document links: thick semi-transparent orange line, no arrowhead, drawn behind
          if (l._synthetic) {
            const parentColorHex = 0xf97316; // orange
            parentEdges.setStrokeStyle({ width: 3, color: parentColorHex, alpha: 0.35, cap: 'round' });
            parentEdges.beginPath();
            parentEdges.moveTo(sx, sy);
            parentEdges.lineTo(tx, ty);
            parentEdges.stroke();
            return;
          }

          const isInFocus = !hasFocus || focusLinkIndices.has(i);
          const isHoveredLink = hoveredLinkRef.current === l;
          const color = getRelationColorRef.current(l);
          const colorHex = color ? parseInt(color.slice(1, 7), 16) : 0x888888;
          const lineAlpha = isHoveredLink ? 1 : (isInFocus ? 0.6 : 0.08);
          const arrowAlpha = isHoveredLink ? 1 : (isInFocus ? 0.75 : 0.08);

          // Effective radii so arrows sit flush against node circles
          const sourceR = getNodeRenderRadius(
            s,
            nodeRadius,
            connectivityByIdRef.current.degreeById,
            entityIdRef.current,
            hasFocus
          );
          const targetR = getNodeRenderRadius(
            t,
            nodeRadius,
            connectivityByIdRef.current.degreeById,
            entityIdRef.current,
            hasFocus
          );

          // Line endpoints: leave gap for each arrowhead that sits on that end
          const lineX1 = sx + ux * (sourceR + (l.bidirectional ? ARROW_LEN : 0));
          const lineY1 = sy + uy * (sourceR + (l.bidirectional ? ARROW_LEN : 0));
          const lineX2 = tx - ux * (targetR + ARROW_LEN);
          const lineY2 = ty - uy * (targetR + ARROW_LEN);

          // Draw line — two thin parallel strokes for bidirectional, one for unidirectional
          const DOUBLE_OFFSET = 1; // perpendicular gap between the two rails
          if (l.bidirectional) {
            const w = isHoveredLink ? 2 : (isInFocus ? 1 : 0.4);
            edges.setStrokeStyle({ width: w, color: colorHex, alpha: lineAlpha });
            // Rail 1 — offset to one side
            edges.beginPath();
            edges.moveTo(lineX1 + px * DOUBLE_OFFSET, lineY1 + py * DOUBLE_OFFSET);
            edges.lineTo(lineX2 + px * DOUBLE_OFFSET, lineY2 + py * DOUBLE_OFFSET);
            edges.stroke();
            // Rail 2 — offset to the other side
            edges.beginPath();
            edges.moveTo(lineX1 - px * DOUBLE_OFFSET, lineY1 - py * DOUBLE_OFFSET);
            edges.lineTo(lineX2 - px * DOUBLE_OFFSET, lineY2 - py * DOUBLE_OFFSET);
            edges.stroke();
          } else {
            edges.setStrokeStyle({ width: isHoveredLink ? 3 : (isInFocus ? 1.5 : 0.5), color: colorHex, alpha: lineAlpha });
            edges.beginPath();
            edges.moveTo(lineX1, lineY1);
            edges.lineTo(lineX2, lineY2);
            edges.stroke();
          }

          // Arrowhead at target (pointing source → target)
          const tipX = tx - ux * targetR;
          const tipY = ty - uy * targetR;
          edges.beginPath();
          edges.moveTo(tipX, tipY);
          edges.lineTo(tipX - ux * ARROW_LEN + px * (ARROW_WIDTH / 2), tipY - uy * ARROW_LEN + py * (ARROW_WIDTH / 2));
          edges.lineTo(tipX - ux * ARROW_LEN - px * (ARROW_WIDTH / 2), tipY - uy * ARROW_LEN - py * (ARROW_WIDTH / 2));
          edges.closePath();
          edges.fill({ color: colorHex, alpha: arrowAlpha });

          // Arrowhead at source (pointing target → source) when bidirectional
          if (l.bidirectional) {
            const tip2X = sx + ux * sourceR;
            const tip2Y = sy + uy * sourceR;
            edges.beginPath();
            edges.moveTo(tip2X, tip2Y);
            edges.lineTo(tip2X + ux * ARROW_LEN + px * (ARROW_WIDTH / 2), tip2Y + uy * ARROW_LEN + py * (ARROW_WIDTH / 2));
            edges.lineTo(tip2X + ux * ARROW_LEN - px * (ARROW_WIDTH / 2), tip2Y + uy * ARROW_LEN - py * (ARROW_WIDTH / 2));
            edges.closePath();
            edges.fill({ color: colorHex, alpha: arrowAlpha });
          }
        });

        // Draw connect-mode ghost line (source node → current mouse position)
        if (connectingRef.current.active && connectingRef.current.sourceNode) {
          const src = connectingRef.current.sourceNode;
          const mx = connectingRef.current.mouseLocal.x;
          const my = connectingRef.current.mouseLocal.y;
          const gdx = mx - (src.x || 0);
          const gdy = my - (src.y || 0);
          const gdist = Math.sqrt(gdx * gdx + gdy * gdy);
          if (gdist > 0) {
            const gux = gdx / gdist;
            const guy = gdy / gdist;
            const gpx = -guy;
            const gpy = gux;
            const GARROW_LEN = 8;
            const GARROW_WIDTH = 7;
            const srcR = getNodeRenderRadius(
              src,
              nodeRadius,
              connectivityByIdRef.current.degreeById,
              entityIdRef.current,
              hasFocus
            );
            const lineStartX = (src.x || 0) + gux * srcR;
            const lineStartY = (src.y || 0) + guy * srcR;
            const lineEndX = mx - gux * GARROW_LEN;
            const lineEndY = my - guy * GARROW_LEN;

            // Dashed ghost line
            edges.setStrokeStyle({ width: 1.5, color: 0xffffff, alpha: 0.55 });
            edges.beginPath();
            edges.moveTo(lineStartX, lineStartY);
            edges.lineTo(lineEndX, lineEndY);
            edges.stroke();

            // Arrowhead at mouse position
            edges.beginPath();
            edges.moveTo(mx, my);
            edges.lineTo(mx - gux * GARROW_LEN + gpx * (GARROW_WIDTH / 2), my - guy * GARROW_LEN + gpy * (GARROW_WIDTH / 2));
            edges.lineTo(mx - gux * GARROW_LEN - gpx * (GARROW_WIDTH / 2), my - guy * GARROW_LEN - gpy * (GARROW_WIDTH / 2));
            edges.closePath();
            edges.fill({ color: 0xffffff, alpha: 0.65 });

            // Highlight source node ring
            const srcColor = getEntityColorRef.current(src);
            const srcColorHex = srcColor ? parseInt(srcColor.slice(1, 7), 16) : 0xffffff;
            edges.setStrokeStyle({ width: 2.5, color: srcColorHex, alpha: 0.9 });
            edges.beginPath();
            edges.drawCircle(src.x || 0, src.y || 0, srcR + 4);
            edges.stroke();

            // Highlight hovered target node ring (if any)
            if (hoveredNodeRef.current && hoveredNodeRef.current !== src) {
              const tgtColor = getEntityColorRef.current(hoveredNodeRef.current);
              const tgtColorHex = tgtColor ? parseInt(tgtColor.slice(1, 7), 16) : 0xffffff;
              const hoveredTargetR = getNodeRenderRadius(
                hoveredNodeRef.current,
                nodeRadius,
                connectivityByIdRef.current.degreeById,
                entityIdRef.current,
                hasFocus
              );
              edges.setStrokeStyle({ width: 2.5, color: tgtColorHex, alpha: 0.85 });
              edges.beginPath();
              edges.drawCircle(hoveredNodeRef.current.x || 0, hoveredNodeRef.current.y || 0, hoveredTargetR + 4);
              edges.stroke();
            }
          }
        }

        // Draw nodes and labels
        // Track which label cache entries are still alive this frame
        const activeLabelIds = new Set();

        for (const n of nodeCopiesRef.current) {
          const r = nodeRadius;
          const x = n.x || 0;
          const y = n.y || 0;

          // Viewport culling — skip rendering off-screen nodes.
          // The node is still in the simulation; only the draw is skipped.
          // Hide cached label too so it doesn't render outside the viewport.
          if (!isPointVisible(x, y)) {
            const cachedLabel = labelCacheRef.current.get(n.id);
            if (cachedLabel) cachedLabel.visible = false;
            // Still count as active so the label object isn't destroyed
            if (n.name) activeLabelIds.add(n.id);
            continue;
          }

          const isHovered = n === hoveredNodeRef.current;
          const isCenterNode = hasFocus && n.id === entityIdRef.current;
          const isInFocus = !hasFocus || focusNodeIds.has(n.id);
          const nodeAlpha = isInFocus ? 0.9 : 0.12;
          const effectiveR = getNodeRenderRadius(
            n,
            r,
            connectivityByIdRef.current.degreeById,
            entityIdRef.current,
            hasFocus
          );

          const color = getEntityColorRef.current(n);
          const colorHex = color ? parseInt(color.slice(1, 7), 16) : 0xffffff;

          // Draw node with hover effect
          if (isHovered && isInFocus) {
            // Draw hover glow
            nodesGfx.beginFill(colorHex, 0.3);
            nodesGfx.drawCircle(x, y, effectiveR + 3);
            nodesGfx.endFill();
          }

          // Draw center node ring
          if (isCenterNode) {
            nodesGfx.setStrokeStyle({ width: 2, color: colorHex, alpha: 0.85 });
            nodesGfx.beginPath();
            nodesGfx.drawCircle(x, y, effectiveR + 5);
            nodesGfx.stroke();
          }

          // Draw main node
          if (n._isDocument) {
            // Document nodes: semi-transparent orange background with solid orange border
            const borderColor = 0xffa500; // orange
            const borderWidth = isHovered ? 2 : 1;
            const borderAlpha = isInFocus ? (isHovered ? 0.9 : 0.7) : 0.12;
            const fillAlpha = isInFocus ? (isHovered ? 0.35 : 0.2) : 0.06;
            nodesGfx.beginFill(borderColor, fillAlpha);
            nodesGfx.setStrokeStyle({ width: borderWidth, color: borderColor, alpha: borderAlpha });
            nodesGfx.drawCircle(x, y, effectiveR);
            nodesGfx.endFill();
            nodesGfx.beginPath();
            nodesGfx.drawCircle(x, y, effectiveR);
            nodesGfx.stroke();
          } else {
            // Entity nodes: filled circle
            nodesGfx.beginFill(colorHex, nodeAlpha);
            nodesGfx.drawCircle(x, y, effectiveR);
            nodesGfx.endFill();

            // Draw outline (thicker if hovered)
            nodesGfx.setStrokeStyle({ width: isHovered ? 2 : 1, alpha: isInFocus ? (isHovered ? 0.7 : 0.35) : 0.1 });
            nodesGfx.beginPath();
            nodesGfx.drawCircle(x, y, effectiveR);
            nodesGfx.stroke();
          }

          // ── Cached label — reuse PIXI.Text across frames ───────────
          if (n.name) {
            activeLabelIds.add(n.id);
            let label = labelCacheRef.current.get(n.id);
            const desiredFontSize = isCenterNode ? 12 : 10;
            const desiredFill = colorsRef.current?.text || '#333333';
            const desiredFont = fontFamilyRef.current || 'Arial';
            const currentZoom = zoomRef.current || 1;
            const adaptiveProgress = currentZoom < LABEL_ADAPTIVE_ZOOM_THRESHOLD
              ? clamp((LABEL_ADAPTIVE_ZOOM_THRESHOLD - currentZoom) / (LABEL_ADAPTIVE_ZOOM_THRESHOLD - MIN_ZOOM_SCALE), 0, 1)
              : 0;
            const connectionCount = connectivityByIdRef.current.degreeById.get(n.id) || 0;
            const hideLabelForSingleConnection = !isCenterNode && connectionCount === 1 && adaptiveProgress > 0;
            const nodePriority = isCenterNode
              ? 1
              : (connectivityByIdRef.current.priorityById.get(n.id) || 0);
            const boostedPriority = getPriorityWeight(nodePriority);
            const adaptiveScreenScale = MIN_LABEL_SCREEN_SCALE + (boostedPriority * (MAX_LABEL_SCREEN_SCALE - MIN_LABEL_SCREEN_SCALE));
            const effectiveScreenScale = lerp(currentZoom, adaptiveScreenScale, adaptiveProgress);
            const labelVisibility = hideLabelForSingleConnection
              ? 0
              : clamp((desiredFontSize * effectiveScreenScale - MIN_LABEL_SCREEN_PX) / desiredFontSize, 0, 1);

            if (!label) {
              // Create once
              label = new PIXI.Text({
                text: n.name,
                style: {
                  fontSize: desiredFontSize,
                  fill: desiredFill,
                  fontFamily: desiredFont,
                  align: 'center',
                },
                resolution: 2,
              });
              label.anchor.set(0.5, 0);
              labelsContainer.addChild(label);
              labelCacheRef.current.set(n.id, label);
              label._prevName = n.name;
              label._prevFontSize = desiredFontSize;
              label._prevFill = desiredFill;
              label._prevFont = desiredFont;
            } else {
              // Update text/style only when they actually change
              if (label._prevName !== n.name) {
                label.text = n.name;
                label._prevName = n.name;
              }
              if (label._prevFontSize !== desiredFontSize || label._prevFill !== desiredFill || label._prevFont !== desiredFont) {
                label.style.fontSize = desiredFontSize;
                label.style.fill = desiredFill;
                label.style.fontFamily = desiredFont;
                label._prevFontSize = desiredFontSize;
                label._prevFill = desiredFill;
                label._prevFont = desiredFont;
              }
              // Re-attach if orphaned
              if (!label.parent) labelsContainer.addChild(label);
            }

            label.visible = labelVisibility > 0.02;
            label.position.set(x, y + effectiveR + 2);
            label.scale.set(currentZoom > 0 ? effectiveScreenScale / currentZoom : 1);
            const baseAlpha = isInFocus ? 1 : 0.2;
            const visibilityAlpha = adaptiveProgress > 0
              ? labelVisibility * (0.3 + boostedPriority * 0.7)
              : labelVisibility;
            label.alpha = baseAlpha * visibilityAlpha;
          }
        }

        // Remove labels for nodes that no longer exist
        for (const [id, label] of labelCacheRef.current) {
          if (!activeLabelIds.has(id)) {
            label.destroy();
            labelCacheRef.current.delete(id);
          }
        }
      };

      renderRef.current = render;

      // Focus camera once sim has settled enough to have meaningful positions
      const doFocusCamera = () => {
        const root = stageRootRef.current;
        if (!root || root.destroyed) return;
        const entityNode = nodeCopiesRef.current.find((n) => n.id === entityIdRef.current);
        if (!entityNode) return;
        const { width: w, height: h } = dimensionsRef.current;
        const targetScale = 1.8;
        const targetX = w / 2 - (entityNode.x || 0) * targetScale;
        const targetY = h / 2 - (entityNode.y || 0) * targetScale;
        animateCameraTo(root, targetX, targetY, targetScale, zoomRef);
      };

      sim.on("tick", () => {
        // Fire deferred camera focus once positions have settled enough
        if (pendingCameraFocusRef.current && sim.alpha() < 0.5) {
          pendingCameraFocusRef.current = false;
          doFocusCamera();
        }
        render();
      });

      // Initial render
      render();

      // Resize behavior if props change
      // (We'll recreate app on width/height changes via effect deps)
      return () => {
        app.canvas.removeEventListener("wheel", onWheel);
      };
    })();

    return () => {
      destroyed = true;

      // Remove global keydown listener for connect-mode ESC
      if (keyDownHandlerRef.current) {
        window.removeEventListener('keydown', keyDownHandlerRef.current);
        keyDownHandlerRef.current = null;
      }

      // Reset connect mode
      connectingRef.current = { active: false, sourceNode: null, mouseLocal: { x: 0, y: 0 } };

      // Stop sim
      if (simRef.current) {
        simRef.current.stop();
        simRef.current = null;
      }

      // Destroy Pixi app
      if (appRef.current) {
        try {
          appRef.current.destroy(true, { children: true });
        } catch (e) {
          console.warn("Error destroying Pixi app:", e);
        }
        appRef.current = null;
      }

      // Clear host
      if (hostRef.current) hostRef.current.innerHTML = "";
      
      // Cleanup label cache
      for (const [, label] of labelCacheRef.current) {
        try { label.destroy(); } catch {}
      }
      labelCacheRef.current.clear();
      spatialGridRef.current = null;

      stageRootRef.current = null;
      parentEdgesGfxRef.current = null;
      edgesGfxRef.current = null;
      nodesGfxRef.current = null;
    };
}, [
    nodeRadius,
    linkDistance,
    chargeStrength,
    collidePadding
]);

  // Update sim nodes in-place when entities are added/removed — no PIXI teardown.
  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;

    const { nodeCopies: nextCopies } = nodesData;
    const prevMap = nodeMapRef.current;

    // Reuse live sim node objects (which carry x/y/vx/vy) for existing entities;
    // merge fresh properties (name, color, etc.) so labels stay current.
    // Brand-new nodes use their pending spawn position if one was recorded, else
    // fall back to the random initial position from the memo.
    const merged = nextCopies.map(n => {
      const existing = prevMap.get(n.id);
      if (existing) {
        // Preserve sim state (x, y, vx, vy, fx, fy), update everything else
        Object.assign(existing, n, { x: existing.x, y: existing.y, vx: existing.vx, vy: existing.vy, fx: existing.fx, fy: existing.fy });
        return existing;
      }
      const pending = pendingNodePositionsRef.current.get(n.id);
      if (pending) {
        pendingNodePositionsRef.current.delete(n.id);
        return { ...n, x: pending.x, y: pending.y };
      }
      return n;
    });
    const mergedMap = new Map(merged.map(n => [n.id, n]));

    nodeCopiesRef.current = merged;
    nodeMapRef.current = mergedMap;

    sim.nodes(nodeCopiesRef.current);
    const linkForce = sim.force('link');
    if (linkForce) linkForce.links(linkCopiesRef.current);
    const collideForce = sim.force('collide');
    if (collideForce) {
      collideForce.radius((node) => getNodeBaseRadius(node, nodeRadius, connectivityByIdRef.current.degreeById) + collidePadding);
    }
    sim.alpha(Math.max(sim.alpha(), 0.15)).restart();
    renderRef.current?.();
  }, [nodesData, nodeRadius, collidePadding]);

  // Update sim link force in-place when relations change — no PIXI teardown.
  useEffect(() => {
    linkCopiesRef.current = linksData;
    const sim = simRef.current;
    if (!sim) return;
    const linkForce = sim.force('link');
    if (linkForce) {
      linkForce.links(linksData);
    }
    const collideForce = sim.force('collide');
    if (collideForce) {
      collideForce.radius((node) => getNodeBaseRadius(node, nodeRadius, connectivityByIdRef.current.degreeById) + collidePadding);
    }
    sim.alpha(Math.max(sim.alpha(), 0.15)).restart();
    renderRef.current?.();
  }, [linksData, nodeRadius, collidePadding]);

  // Focus: highlight nodes/links one step connected to entityId; zoom to that node
  useEffect(() => {
    entityIdRef.current = entityId;

    const nodeCopies = nodeCopiesRef.current;
    const linkCopies = linkCopiesRef.current;

    if (entityId) {
      const focusNodeIds = new Set([entityId]);
      const focusLinkIndices = new Set();

      linkCopies.forEach((link, i) => {
        const sourceId = typeof link.source === "object" ? (link.source?.id ?? link.source) : link.source;
        const targetId = typeof link.target === "object" ? (link.target?.id ?? link.target) : link.target;
        if (sourceId === entityId || targetId === entityId) {
          focusLinkIndices.add(i);
          focusNodeIds.add(sourceId);
          focusNodeIds.add(targetId);
        }
      });

      focusSetRef.current = { focusNodeIds, focusLinkIndices };

      // Animate camera: fire immediately if root is ready, otherwise
      // defer to the sim tick handler (handles async PIXI init case).
      const entityNode = nodeCopies.find((n) => n.id === entityId);
      const root = stageRootRef.current;
      if (entityNode && root && !root.destroyed) {
        const { width: w, height: h } = dimensionsRef.current;
        const targetScale = 1.8;
        const targetX = w / 2 - (entityNode.x || 0) * targetScale;
        const targetY = h / 2 - (entityNode.y || 0) * targetScale;
        animateCameraTo(root, targetX, targetY, targetScale, zoomRef);
      } else {
        // Root not ready yet — will fire from sim tick once positions settle
        pendingCameraFocusRef.current = true;
      }
    } else {
      pendingCameraFocusRef.current = false;
      focusSetRef.current = { focusNodeIds: new Set(), focusLinkIndices: new Set() };
    }

    renderRef.current?.();
  }, [entityId, nodesData]);

  return <div
    ref={hostRef}
    style={{
      width: "100%",
      height: "100%",
      flexGrow: 1,
      overflow: "hidden",
      borderRadius: 8,
      userSelect: "none"
    }}
  />
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(start, end, t) {
  return start + (end - start) * t;
}

function getPriorityWeight(priority) {
  return Math.pow(clamp(priority, 0, 1), NODE_PRIORITY_EXPONENT);
}


function getNodeRadiusScale(connectionCount) {
  if (connectionCount <= 1) return NODE_RADIUS_MIN_SCALE;
  if (connectionCount === 2) return 1;
  // Logistic growth for 3+ connections
  // scale = min + (max-min) * (1 / (1 + exp(-k*(n-x0))))
  const n = connectionCount;
  const min = 1;
  const max = NODE_RADIUS_MAX_SCALE;
  const k = NODE_RADIUS_LOGISTIC_K;
  const x0 = NODE_RADIUS_LOGISTIC_X0;
  const logistic = 1 / (1 + Math.exp(-k * (n - x0)));
  return min + (max - min) * logistic;
}

function getNodeBaseRadius(node, baseRadius, degreeById) {
  const connectionCount = degreeById.get(node.id) || 0;
  const docScale = node._isDocument ? 1.25 : 1;
  return baseRadius * getNodeRadiusScale(connectionCount) * docScale;
}

function getNodeRenderRadius(node, baseRadius, degreeById, entityId, hasFocus) {
  const isCenterNode = hasFocus && node.id === entityId;
  const radius = getNodeBaseRadius(node, baseRadius, degreeById);
  const centerScale = isCenterNode ? 1.3 : 1;
  return radius * centerScale;
}

function animateCameraTo(root, targetX, targetY, targetScale, zoomRef) {
  const startX = root.position.x;
  const startY = root.position.y;
  const startScale = zoomRef.current;
  const duration = 650;
  const startTime = performance.now();

  const step = (now) => {
    if (root.destroyed) return;
    const t = Math.min((now - startTime) / duration, 1);
    const ease = 1 - Math.pow(1 - t, 3); // cubic ease-out

    root.position.x = startX + (targetX - startX) * ease;
    root.position.y = startY + (targetY - startY) * ease;
    const newScale = startScale + (targetScale - startScale) * ease;
    root.scale.set(newScale);
    zoomRef.current = newScale;

    if (t < 1) requestAnimationFrame(step);
  };

  requestAnimationFrame(step);
}
