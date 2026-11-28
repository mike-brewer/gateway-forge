import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Column, Icon, Row } from "../../common/dom";
import { useStateStore } from "../../stores/useStateStore";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useMenuStore } from "../../stores/useMenuStore";
import { useHistory } from "../../utils/history";
import { capitalize } from "../../utils/helpers";
import { CanvasToolbar } from "./CanvasToolbar";
import { CanvasCard } from "./CanvasCard";
import { CanvasEdges } from "./CanvasEdges";
import { CanvasControlsPanel } from "./CanvasControlsPanel";
import { CanvasMinimap } from "./CanvasMinimap";
import { CanvasControlBar } from "./CanvasControlBar";
import {
    CARD_TYPES, createCard, createEdge, createCanvasSettings,
    addCard, updateCard, removeCard, removeCards, removeEdgesForCards,
    addEdge, updateEdge, removeEdge,
    hitTestCards, hitTestResizeHandle,
    MIN_CARD_WIDTH, MIN_CARD_HEIGHT,
    RESIZE_CURSORS,
    EDGE_MODES, DASH_PRESETS,
    snapToGrid, nearestAnchorPoint, isShapeCard,
    resolveEdgeEndpointsAnchor,
} from "./canvasHelpers";


// ─── constants ───────────────────────────────────────────────────────
const DOT_SPACING     = 24;
const DOT_RADIUS      = 1.2;
const MIN_ZOOM        = 0.3;
const MAX_ZOOM        = 2;
const ZOOM_FACTOR     = 1.08;
const CLICK_THRESHOLD = 4;

const MODES = { SELECT: 'select', PAN: 'pan', EDGE: 'edge' };

const EMPTY_CARDS = [];
const EMPTY_EDGES = [];


// ─── useCanvasTransform ──────────────────────────────────────────────
function useCanvasTransform() {
    const panRef  = useRef({ x: 0, y: 0 });
    const zoomRef = useRef(1);
    const hostRef = useRef(null);

    const apply = useCallback(() => {
        const el = hostRef.current;
        if (!el) return;
        const { x, y } = panRef.current;
        const z = zoomRef.current;
        el.style.setProperty('--cx', `${x}px`);
        el.style.setProperty('--cy', `${y}px`);
        el.style.setProperty('--z',  `${z}`);
    }, []);

    return { panRef, zoomRef, hostRef, apply };
}

// ─── screen → world ─────────────────────────────────────────────────
function screenToWorld(clientX, clientY, hostEl, panRef, zoomRef) {
    const rect = hostEl.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
        x: (sx - panRef.current.x) / zoomRef.current,
        y: (sy - panRef.current.y) / zoomRef.current,
    };
}


// ─── component ───────────────────────────────────────────────────────
export const CanvasWorkspace = ({ colors, layoutIndex, resizeDeps, entityId }) => {
    const updateEntity = useEntitiesStore((s) => s.update);
    const entity = useEntitiesStore((s) => s.byId[entityId]);
    const { setScope, pushHistory } = useHistory();

    // --- data from entity ---
    const cards = entity?.data?.canvasCards || EMPTY_CARDS;
    const rawEdges = entity?.data?.canvasEdges || EMPTY_EDGES;
    const canvasSettings = useMemo(() => {
        return entity?.data?.canvasSettings || createCanvasSettings();
    }, [entity?.data?.canvasSettings]);

    // filter out any orphaned edges that aren't connected to two cards
    const edges = useMemo(() => {
        return rawEdges.filter(e => e.fromCardId && e.toCardId);
    }, [rawEdges]);

    const cardsById = useMemo(() => {
        const m = {};
        for (const c of cards) m[c.id] = c;
        return m;
    }, [cards]);

    // groups render first (bottom layer), then everything else on top
    const sortedCards = useMemo(() => {
        const groups = [];
        const rest = [];
        for (const c of cards) {
            if (c.type === CARD_TYPES.GROUP) groups.push(c);
            else rest.push(c);
        }
        return [...groups, ...rest];
    }, [cards]);

    // --- transform refs ---
    const { panRef, zoomRef, hostRef, apply } = useCanvasTransform();

    // --- interaction state ---
    const [mode, setMode]                     = useState(MODES.SELECT);
    const [selectedCardIds, setSelectedCardIds] = useState([]);  // array of card ids
    const [selectedEdgeId, setSelectedEdgeId] = useState(null);
    const [pendingEdge, setPendingEdge]       = useState(null);
    const [liveEndpoint, setLiveEndpoint]     = useState(null); // { edgeId, x1,y1,x2,y2,side1,side2 } while dragging an endpoint
    const [edgeHoverCardId, setEdgeHoverCardId] = useState(null);
    const [showControls, setShowControls]     = useState(false);
    const [showMinimap, setShowMinimap]       = useState(false);
    const [selectionRect, setSelectionRect]   = useState(null); // rubber-band { x,y,w,h } in world-space
    // anchorSnap: { cardId, point } | null — collapsed from two separate states
    const [anchorSnap, setAnchorSnap]         = useState(null);
    const [zoomLevel, setZoomLevel]           = useState(1);

    // --- refs for drag / resize (avoid re-renders during pointer moves) ---
    const interactionRef = useRef(null);
    // shape: { kind: 'pan'|'drag'|'resize'|'edge'|'select', ... }

    // live position overrides during drag/resize — maps cardId → { x, y, width?, height? }
    const [dragOverrides, setDragOverrides] = useState(null);

    const modeRef = useRef(mode);
    modeRef.current = mode;

    // Space-key temporary pan
    const spacePanRef   = useRef(false);
    const prePanModeRef = useRef(MODES.SELECT);

    // anchorSnapRef mirrors anchorSnap for use in pointer callbacks without stale closure issues
    const anchorSnapRef = useRef(anchorSnap);
    anchorSnapRef.current = anchorSnap;

    // keep stable ref to selectedCardIds for pointer callbacks
    const selectedCardIdsRef = useRef(selectedCardIds);
    selectedCardIdsRef.current = selectedCardIds;
    const selectedEdgeIdRef = useRef(selectedEdgeId);
    selectedEdgeIdRef.current = selectedEdgeId;

    // clear edge hover when leaving edge mode
    useEffect(() => {
        if (mode !== MODES.EDGE) {
            setEdgeHoverCardId(null);
            setAnchorSnap(null);
        }
    }, [mode]);

    // keep a ref to latest cards/edges for use in callbacks
    const cardsRef = useRef(cards);
    cardsRef.current = cards;
    const edgesRef = useRef(edges);
    edgesRef.current = edges;

    // pre-computed Set for O(1) selection lookup
    const selectedSet = useMemo(() => new Set(selectedCardIds), [selectedCardIds]);

    // cardsById with live drag/resize overrides merged in (for edge rendering)
    const liveCardsById = useMemo(() => {
        if (!dragOverrides) return cardsById;
        const m = { ...cardsById };
        for (const [id, patch] of Object.entries(dragOverrides)) {
            if (m[id]) m[id] = { ...m[id], ...patch };
        }
        return m;
    }, [cardsById, dragOverrides]);

    useEffect(() => { setScope(entityId); }, [entityId]);
    useEffect(() => { apply(); }, []);

    // ── persist helpers ─────────────────────────────────────────────
    const persistCards = useCallback((nextCards) => {
        const data = useEntitiesStore.getState().byId[entityId]?.data || {};
        const currentCards = data.canvasCards || [];
        updateEntity(entityId, { data: { ...data, canvasCards: nextCards } });
        pushHistory({
            type: 'Persist Cards',
            undo: () => {
                const d = useEntitiesStore.getState().byId[entityId]?.data || {};
                updateEntity(entityId, { data: { ...d, canvasCards: currentCards } });
            },
            redo: () => {
                const d = useEntitiesStore.getState().byId[entityId]?.data || {};
                updateEntity(entityId, { data: { ...d, canvasCards: nextCards } });
            },
        });
    }, [entityId, pushHistory, updateEntity]);

    const persistEdges = useCallback((nextEdges) => {
        const data = useEntitiesStore.getState().byId[entityId]?.data || {};
        const currentEdges = data.canvasEdges || [];
        updateEntity(entityId, { data: { ...data, canvasEdges: nextEdges } });
        pushHistory({
            type: 'Persist Edges',
            undo: () => {
                const d = useEntitiesStore.getState().byId[entityId]?.data || {};
                updateEntity(entityId, { data: { ...d, canvasEdges: currentEdges } });
            },
            redo: () => {
                const d = useEntitiesStore.getState().byId[entityId]?.data || {};
                updateEntity(entityId, { data: { ...d, canvasEdges: nextEdges } });
            },
        });
    }, [entityId, pushHistory, updateEntity]);

    const persistCanvasSettings = useCallback((nextSettings) => {
        const data = useEntitiesStore.getState().byId[entityId]?.data || {};
        const currentSettings = data.canvasSettings || createCanvasSettings();
        updateEntity(entityId, { data: { ...data, canvasSettings: nextSettings } });
        pushHistory({
            type: 'Persist Canvas Settings',
            undo: () => {
                const d = useEntitiesStore.getState().byId[entityId]?.data || {};
                updateEntity(entityId, { data: { ...d, canvasSettings: currentSettings } });
            },
            redo: () => {
                const d = useEntitiesStore.getState().byId[entityId]?.data || {};
                updateEntity(entityId, { data: { ...d, canvasSettings: nextSettings } });
            },
        });
    }, [entityId, pushHistory, updateEntity]);

    const onUpdateCard = useCallback((cardId, patch) => {
        const cur = useEntitiesStore.getState().byId[entityId]?.data?.canvasCards || [];
        persistCards(updateCard(cur, cardId, patch));
    }, [entityId, persistCards]);

    const onUpdateEdge = useCallback((edgeId, patch) => {
        const cur = useEntitiesStore.getState().byId[entityId]?.data?.canvasEdges || [];
        persistEdges(updateEdge(cur, edgeId, patch));
    }, [entityId, persistEdges]);

    // ── add card at world position ──────────────────────────────────
    const addCardAtWorld = useCallback((type, wx, wy, extra = {}) => {
        const card = createCard(type, wx, wy, extra);
        const cur = useEntitiesStore.getState().byId[entityId]?.data?.canvasCards || [];
        persistCards(addCard(cur, card));
        setSelectedCardIds([card.id]);
        setSelectedEdgeId(null);
        useMenuStore.getState().closeGroup('custom-menu');
        return card;
    }, [entityId, persistCards]);

    const deleteCard = useCallback((cardId) => {
        const data = useEntitiesStore.getState().byId[entityId]?.data || {};
        const prevCards = data.canvasCards || [];
        const prevEdges = data.canvasEdges || [];
        const nextCards = removeCard(prevCards, cardId);
        const nextEdges = prevEdges.filter(e => e.fromCardId !== cardId && e.toCardId !== cardId);
        updateEntity(entityId, { data: { ...data, canvasCards: nextCards, canvasEdges: nextEdges } });
        pushHistory({
            type: 'Delete Card',
            undo: () => {
                const d = useEntitiesStore.getState().byId[entityId]?.data || {};
                updateEntity(entityId, { data: { ...d, canvasCards: prevCards, canvasEdges: prevEdges } });
            },
            redo: () => {
                const d = useEntitiesStore.getState().byId[entityId]?.data || {};
                updateEntity(entityId, { data: { ...d, canvasCards: nextCards, canvasEdges: nextEdges } });
            },
        });
        setSelectedCardIds(prev => prev.filter(id => id !== cardId));
    }, [entityId, pushHistory, updateEntity]);

    const deleteSelectedCards = useCallback((ids) => {
        if (!ids || ids.length === 0) return;
        const data = useEntitiesStore.getState().byId[entityId]?.data || {};
        const prevCards = data.canvasCards || [];
        const prevEdges = data.canvasEdges || [];
        const nextCards = removeCards(prevCards, ids);
        const nextEdges = removeEdgesForCards(prevEdges, ids);
        updateEntity(entityId, { data: { ...data, canvasCards: nextCards, canvasEdges: nextEdges } });
        pushHistory({
            type: 'Delete Cards',
            undo: () => {
                const d = useEntitiesStore.getState().byId[entityId]?.data || {};
                updateEntity(entityId, { data: { ...d, canvasCards: prevCards, canvasEdges: prevEdges } });
            },
            redo: () => {
                const d = useEntitiesStore.getState().byId[entityId]?.data || {};
                updateEntity(entityId, { data: { ...d, canvasCards: nextCards, canvasEdges: nextEdges } });
            },
        });
        setSelectedCardIds([]);
        setSelectedEdgeId(null);
        useMenuStore.getState().closeGroup('custom-menu');
    }, [entityId, pushHistory, updateEntity]);

    const deleteEdge = useCallback((edgeId) => {
        const cur = useEntitiesStore.getState().byId[entityId]?.data?.canvasEdges || [];
        persistEdges(removeEdge(cur, edgeId));
        if (selectedEdgeId === edgeId) setSelectedEdgeId(null);
    }, [entityId, persistEdges, selectedEdgeId]);

    // ── zoom to fit ─────────────────────────────────────────────────
    const zoomToFit = useCallback(() => {
        const el = hostRef.current;
        if (!el) return;
        const cur = useEntitiesStore.getState().byId[entityId]?.data?.canvasCards || [];
        if (!cur.length) return;

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const c of cur) {
            if (c.x < minX) minX = c.x;
            if (c.y < minY) minY = c.y;
            if (c.x + c.width  > maxX) maxX = c.x + c.width;
            if (c.y + c.height > maxY) maxY = c.y + c.height;
        }
        const PAD = 60;
        const worldW = maxX - minX + PAD * 2;
        const worldH = maxY - minY + PAD * 2;

        const rect = el.getBoundingClientRect();
        const scaleX = rect.width  / worldW;
        const scaleY = rect.height / worldH;
        const newZ = Math.min(scaleX, scaleY, MAX_ZOOM);
        const newCZ = Math.max(newZ, MIN_ZOOM);

        const cx = (minX - PAD) + worldW / 2;
        const cy = (minY - PAD) + worldH / 2;
        panRef.current = {
            x: rect.width  / 2 - cx * newCZ,
            y: rect.height / 2 - cy * newCZ,
        };
        zoomRef.current = newCZ;
        setZoomLevel(newCZ);
        apply();
    }, [entityId, hostRef, panRef, zoomRef, apply]);


    // ── pointer handlers ────────────────────────────────────────────
    const onPointerDown = useCallback((e) => {
        if (e.button !== 0) return;
        const el = hostRef.current;
        if (!el) return;

        const w = screenToWorld(e.clientX, e.clientY, el, panRef, zoomRef);
        const currentMode = modeRef.current;

        // --- pan mode: always pan regardless of what's under cursor ---
        if (currentMode === MODES.PAN) {
            interactionRef.current = {
                kind: 'pan',
                startX: e.clientX, startY: e.clientY,
                sx: panRef.current.x, sy: panRef.current.y,
            };
            el.setPointerCapture(e.pointerId);
            return;
        }

        // --- edge mode: start drawing an edge (only from a card) ---
        if (currentMode === MODES.EDGE) {
            const hit = hitTestCards(cardsRef.current, w.x, w.y);
            if (!hit) return;                          // must start on a card
            const curSettings = useEntitiesStore.getState().byId[entityId]?.data?.canvasSettings;
            const effectiveMode = curSettings?.defaultEdgeMode || EDGE_MODES.DYNAMIC;
            let fromAnchor = null;
            if (effectiveMode === EDGE_MODES.ANCHOR) {
                // Always assign a fixed anchor in anchor mode — use snap if available, else nearest
                const snapNow = anchorSnapRef.current;
                fromAnchor = snapNow?.point?.id ?? nearestAnchorPoint(hit, w.x, w.y).id;
            }
            interactionRef.current = {
                kind: 'edge',
                fromCardId: hit.id,
                fromAnchor,
                fromX: w.x, fromY: w.y,
            };
            setPendingEdge({ x1: w.x, y1: w.y, x2: w.x, y2: w.y });
            el.setPointerCapture(e.pointerId);
            return;
        }

        // --- select mode ---
        if (currentMode === MODES.SELECT) {
            // check endpoint drag handles (ANCHOR-mode selected edges)
            const endpointEl = e.target.closest('[data-endpoint]');
            if (endpointEl) {
                const endKind  = endpointEl.getAttribute('data-endpoint'); // 'from' | 'to'
                const epEdgeId = endpointEl.getAttribute('data-edge-id');
                const epEdge   = edgesRef.current.find(ed => ed.id === epEdgeId);
                if (epEdge) {
                    setSelectedEdgeId(epEdgeId);
                    setSelectedCardIds([]);
                    const cbid = cardsRef.current.reduce((a, c) => { a[c.id] = c; return a; }, {});
                    const pts  = resolveEdgeEndpointsAnchor(epEdge, cbid);
                    interactionRef.current = {
                        kind: 'endpoint-drag',
                        edgeId: epEdgeId,
                        endKind,
                        fixedX:    endKind === 'from' ? pts.x2 : pts.x1,
                        fixedY:    endKind === 'from' ? pts.y2 : pts.y1,
                        fixedSide: endKind === 'from' ? pts.side2 : pts.side1,
                    };
                    el.setPointerCapture(e.pointerId);
                    return;
                }
            }

            // check resize handle
            const resizeEl = e.target.closest('[data-resize]');
            if (resizeEl) {
                const handle = resizeEl.getAttribute('data-resize');
                const cardEl = resizeEl.closest('[data-card-id]');
                const cardId = cardEl?.getAttribute('data-card-id');
                const card = cardId && cardsRef.current.find(c => c.id === cardId);
                if (card && handle && !card.locked) {
                    setSelectedCardIds([cardId]);
                    setSelectedEdgeId(null);
                    interactionRef.current = {
                        kind: 'resize',
                        cardId,
                        handle,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: card.x, origY: card.y,
                        origW: card.width, origH: card.height,
                    };
                    el.setPointerCapture(e.pointerId);
                    return;
                }
            }

            // check edge click
            const edgeEl = e.target.closest('[data-edge-id]');
            if (edgeEl) {
                const eid = edgeEl.getAttribute('data-edge-id');
                setSelectedEdgeId(eid);
                setSelectedCardIds([]);
                return;
            }

            // check drag handle → drag card(s)
            const dragHandleEl = e.target.closest('[data-card-drag]');
            if (dragHandleEl) {
                const dragCardId = dragHandleEl.getAttribute('data-card-drag');
                const hit = cardsRef.current.find(c => c.id === dragCardId);
                if (hit && !hit.locked) {
                    // Determine which cards to move
                    const prevIds  = selectedCardIdsRef.current;
                    const inSelection = prevIds.includes(hit.id);

                    // Shift+click: toggle this card in/out of selection, no drag
                    if (e.shiftKey) {
                        setSelectedCardIds(inSelection
                            ? prevIds.filter(id => id !== hit.id)
                            : [...prevIds, hit.id]);
                        setSelectedEdgeId(null);
                        return;
                    }

                    // If card is in existing multi-selection, drag all of them
                    const idsToMove = inSelection && prevIds.length > 1
                        ? prevIds
                        : [hit.id];

                    if (!inSelection || prevIds.length === 1) {
                        setSelectedCardIds([hit.id]);
                    }
                    setSelectedEdgeId(null);

                    const groupCards = idsToMove.length > 1
                        ? idsToMove
                            .map(id => cardsRef.current.find(c => c.id === id))
                            .filter(Boolean)
                            .map(c => ({ id: c.id, origX: c.x, origY: c.y }))
                        : getGroupCards(cardsRef.current, hit);

                    interactionRef.current = {
                        kind: 'drag',
                        cardId: hit.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: hit.x,
                        origY: hit.y,
                        groupCards,
                    };
                    el.setPointerCapture(e.pointerId);
                    return;
                }
            }

            // card body click — selects AND starts a potential drag
            const cardEl = e.target.closest('[data-card-id]');
            if (cardEl) {
                const cid = cardEl.getAttribute('data-card-id');
                const hitCard = cardsRef.current.find(c => c.id === cid);
                if (e.shiftKey) {
                    setSelectedCardIds(prev =>
                        prev.includes(cid) ? prev.filter(id => id !== cid) : [...prev, cid]);
                    setSelectedEdgeId(null);
                    return;
                }
                const prevIds = selectedCardIdsRef.current;
                const inSelection = prevIds.includes(cid);
                const idsToMove = inSelection && prevIds.length > 1 ? prevIds : [cid];
                if (!inSelection) setSelectedCardIds([cid]);
                setSelectedEdgeId(null);
                if (hitCard && !hitCard.locked) {
                    const groupCards = idsToMove.length > 1
                        ? idsToMove.map(id => cardsRef.current.find(c => c.id === id)).filter(Boolean).map(c => ({ id: c.id, origX: c.x, origY: c.y }))
                        : getGroupCards(cardsRef.current, hitCard);
                    interactionRef.current = {
                        kind: 'drag',
                        cardId: cid,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: hitCard.x,
                        origY: hitCard.y,
                        groupCards,
                    };
                    el.setPointerCapture(e.pointerId);
                }
                return;
            }

            // empty space: start rubber-band selection
            setSelectedCardIds([]);
            setSelectedEdgeId(null);
            interactionRef.current = {
                kind: 'select',
                startX: e.clientX, startY: e.clientY,
                startWX: w.x, startWY: w.y,
            };
            el.setPointerCapture(e.pointerId);
            return;
        }
    }, [entityId]);

    const onPointerMove = useCallback((e) => {
        const el = hostRef.current;
        if (!el) return;
        const ix = interactionRef.current;

        // In edge mode (even before click), highlight cards under cursor + anchor snap
        if (!ix && modeRef.current === MODES.EDGE) {
            const w = screenToWorld(e.clientX, e.clientY, el, panRef, zoomRef);
            const hoverHit = hitTestCards(cardsRef.current, w.x, w.y);
            setEdgeHoverCardId(hoverHit?.id ?? null);

            // Anchor snap: show anchor points on hovered card
            const curSettings = useEntitiesStore.getState().byId[entityId]?.data?.canvasSettings;
            const effectiveMode = curSettings?.defaultEdgeMode || EDGE_MODES.DYNAMIC;
            if (effectiveMode === EDGE_MODES.ANCHOR && hoverHit) {
                const nearest = nearestAnchorPoint(hoverHit, w.x, w.y);
                setAnchorSnap({ cardId: hoverHit.id, point: nearest });
            } else {
                setAnchorSnap(null);
            }
            return;
        }

        if (!ix) return;

        if (ix.kind === 'endpoint-drag') {
            const w = screenToWorld(e.clientX, e.clientY, el, panRef, zoomRef);
            const hoverHit = hitTestCards(cardsRef.current, w.x, w.y);
            setEdgeHoverCardId(hoverHit?.id ?? null);
            let liveX = w.x, liveY = w.y, liveSide = null;
            if (hoverHit) {
                const nearest = nearestAnchorPoint(hoverHit, w.x, w.y);
                setAnchorSnap({ cardId: hoverHit.id, point: nearest });
                liveX = nearest.x; liveY = nearest.y; liveSide = nearest.side;
            } else {
                setAnchorSnap(null);
            }
            const isFrom = ix.endKind === 'from';
            setLiveEndpoint({
                edgeId: ix.edgeId,
                x1: isFrom ? liveX     : ix.fixedX,
                y1: isFrom ? liveY     : ix.fixedY,
                x2: isFrom ? ix.fixedX : liveX,
                y2: isFrom ? ix.fixedY : liveY,
                side1: isFrom ? liveSide      : ix.fixedSide,
                side2: isFrom ? ix.fixedSide  : liveSide,
            });
            return;
        }

        if (ix.kind === 'pan') {
            const dx = e.clientX - ix.startX;
            const dy = e.clientY - ix.startY;
            panRef.current = { x: ix.sx + dx, y: ix.sy + dy };
            apply();
            return;
        }

        if (ix.kind === 'select') {
            // rubber-band: compute world-space selection rect
            const w = screenToWorld(e.clientX, e.clientY, el, panRef, zoomRef);
            const rx = Math.min(ix.startWX, w.x);
            const ry = Math.min(ix.startWY, w.y);
            const rw = Math.abs(w.x - ix.startWX);
            const rh = Math.abs(w.y - ix.startWY);
            if (rw > 2 || rh > 2) {
                setSelectionRect({ x: rx, y: ry, width: rw, height: rh });
            }
            return;
        }

        if (ix.kind === 'drag') {
            const dx = (e.clientX - ix.startX) / zoomRef.current;
            const dy = (e.clientY - ix.startY) / zoomRef.current;
            // Small threshold so a card-body click doesn't micro-snap the card
            if (Math.abs(e.clientX - ix.startX) < 3 && Math.abs(e.clientY - ix.startY) < 3) return;
            const cardEl = el.querySelector(`[data-card-id="${ix.cardId}"]`);
            if (cardEl) {
                cardEl.style.left = `${ix.origX + dx}px`;
                cardEl.style.top  = `${ix.origY + dy}px`;
            }
            if (ix.groupCards) {
                for (const gc of ix.groupCards) {
                    const gcEl = el.querySelector(`[data-card-id="${gc.id}"]`);
                    if (gcEl) {
                        gcEl.style.left = `${gc.origX + dx}px`;
                        gcEl.style.top  = `${gc.origY + dy}px`;
                    }
                }
            }
            const overrides = { [ix.cardId]: { x: ix.origX + dx, y: ix.origY + dy } };
            if (ix.groupCards) {
                for (const gc of ix.groupCards) {
                    overrides[gc.id] = { x: gc.origX + dx, y: gc.origY + dy };
                }
            }
            setDragOverrides(overrides);
            return;
        }

        if (ix.kind === 'resize') {
            const dx = (e.clientX - ix.startX) / zoomRef.current;
            const dy = (e.clientY - ix.startY) / zoomRef.current;
            const r = computeResize(ix, dx, dy);
            const cardEl = el.querySelector(`[data-card-id="${ix.cardId}"]`);
            if (cardEl) {
                cardEl.style.left   = `${r.x}px`;
                cardEl.style.top    = `${r.y}px`;
                cardEl.style.width  = `${r.width}px`;
                cardEl.style.height = `${r.height}px`;
            }
            setDragOverrides({ [ix.cardId]: r });
            return;
        }

        if (ix.kind === 'edge') {
            const w = screenToWorld(e.clientX, e.clientY, el, panRef, zoomRef);
            const hoverHit = hitTestCards(cardsRef.current, w.x, w.y);
            setEdgeHoverCardId(hoverHit?.id ?? null);

            // Anchor snap during active edge draw
            const curSettings = useEntitiesStore.getState().byId[entityId]?.data?.canvasSettings;
            const effectiveMode = curSettings?.defaultEdgeMode || EDGE_MODES.DYNAMIC;
            if (effectiveMode === EDGE_MODES.ANCHOR && hoverHit) {
                const nearest = nearestAnchorPoint(hoverHit, w.x, w.y);
                setAnchorSnap({ cardId: hoverHit.id, point: nearest });
                setPendingEdge(prev => prev ? { ...prev, x2: nearest.x, y2: nearest.y } : null);
            } else {
                setAnchorSnap(hoverHit ? { cardId: hoverHit.id, point: null } : null);
                setPendingEdge(prev => prev ? { ...prev, x2: w.x, y2: w.y } : null);
            }
            return;
        }
    }, [entityId]);

    const onPointerUp = useCallback((e) => {
        const ix = interactionRef.current;
        if (!ix) return;
        const el = hostRef.current;
        interactionRef.current = null;
        el?.releasePointerCapture(e.pointerId);

        if (ix.kind === 'endpoint-drag') {
            setEdgeHoverCardId(null);
            setAnchorSnap(null);
            setLiveEndpoint(null);
            const w = screenToWorld(e.clientX, e.clientY, el, panRef, zoomRef);
            const hit = hitTestCards(cardsRef.current, w.x, w.y);
            if (hit) {
                const snapNow = anchorSnapRef.current;
                const anchorId = snapNow?.point?.id ?? nearestAnchorPoint(hit, w.x, w.y).id;
                const cur = useEntitiesStore.getState().byId[entityId]?.data?.canvasEdges || [];
                const patch = ix.endKind === 'from'
                    ? { fromCardId: hit.id, fromAnchor: anchorId }
                    : { toCardId:   hit.id, toAnchor:   anchorId };
                persistEdges(updateEdge(cur, ix.edgeId, patch));
            }
            return;
        }

        if (ix.kind === 'select') {
            setSelectionRect(null);
            if (rect && (rect.width > 4 || rect.height > 4)) {
                const hits = cardsRef.current.filter(c =>
                    c.x < rect.x + rect.width &&
                    c.x + c.width  > rect.x &&
                    c.y < rect.y + rect.height &&
                    c.y + c.height > rect.y
                );
                setSelectedCardIds(hits.map(c => c.id));
            }
            return;
        }

        if (ix.kind === 'drag') {
            const dx = (e.clientX - ix.startX) / zoomRef.current;
            const dy = (e.clientY - ix.startY) / zoomRef.current;
            if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
                const curSettings = useEntitiesStore.getState().byId[entityId]?.data?.canvasSettings;
                const snap = curSettings?.snapEnabled ? curSettings.snapSize || 20 : null;
                let cur = useEntitiesStore.getState().byId[entityId]?.data?.canvasCards || [];
                const nx = snap ? snapToGrid(ix.origX + dx, snap) : ix.origX + dx;
                const ny = snap ? snapToGrid(ix.origY + dy, snap) : ix.origY + dy;
                cur = updateCard(cur, ix.cardId, { x: nx, y: ny });
                if (ix.groupCards) {
                    for (const gc of ix.groupCards) {
                        const gx = snap ? snapToGrid(gc.origX + dx, snap) : gc.origX + dx;
                        const gy = snap ? snapToGrid(gc.origY + dy, snap) : gc.origY + dy;
                        cur = updateCard(cur, gc.id, { x: gx, y: gy });
                    }
                }
                persistCards(cur);
            }
            setDragOverrides(null);
            return;
        }

        if (ix.kind === 'resize') {
            const dx = (e.clientX - ix.startX) / zoomRef.current;
            const dy = (e.clientY - ix.startY) / zoomRef.current;
            let r = computeResize(ix, dx, dy);
            const curSettings = useEntitiesStore.getState().byId[entityId]?.data?.canvasSettings;
            const snap = curSettings?.snapEnabled ? curSettings.snapSize || 20 : null;
            if (snap) {
                r = {
                    x: snapToGrid(r.x, snap), y: snapToGrid(r.y, snap),
                    width:  Math.max(MIN_CARD_WIDTH,  snapToGrid(r.width, snap)),
                    height: Math.max(MIN_CARD_HEIGHT, snapToGrid(r.height, snap)),
                };
            }
            const cur = useEntitiesStore.getState().byId[entityId]?.data?.canvasCards || [];
            persistCards(updateCard(cur, ix.cardId, r));
            setDragOverrides(null);
            return;
        }

        if (ix.kind === 'edge') {
            setEdgeHoverCardId(null);
            setAnchorSnap(null);

            const w = screenToWorld(e.clientX, e.clientY, el, panRef, zoomRef);
            const hit = hitTestCards(cardsRef.current, w.x, w.y);
            if (hit && ix.fromCardId && hit.id !== ix.fromCardId) {
                const curSettings = useEntitiesStore.getState().byId[entityId]?.data?.canvasSettings;
                const effectiveMode = curSettings?.defaultEdgeMode || EDGE_MODES.DYNAMIC;
                let toAnchor = null;
                if (effectiveMode === EDGE_MODES.ANCHOR) {
                    // Always assign a fixed anchor — use snap if available, else nearest
                    const snapNow = anchorSnapRef.current;
                    toAnchor = snapNow?.point?.id ?? nearestAnchorPoint(hit, w.x, w.y).id;
                }
                const edge = createEdge({
                    fromCardId:      ix.fromCardId,
                    toCardId:        hit.id,
                    fromAnchor:      ix.fromAnchor ?? null,
                    toAnchor,
                    mode:            curSettings?.defaultEdgeMode       || null,
                    strokeDasharray: curSettings?.defaultEdgeDasharray  ?? null,
                    color:           curSettings?.defaultEdgeColor      || null,
                    arrowStart:      curSettings?.defaultArrowStart     ?? null,
                    arrowEnd:        curSettings?.defaultArrowEnd       ?? null,
                });
                const cur = useEntitiesStore.getState().byId[entityId]?.data?.canvasEdges || [];
                persistEdges(addEdge(cur, edge));
                setSelectedEdgeId(edge.id);
            }
            setPendingEdge(null);
            setMode(MODES.SELECT); // auto-return to SELECT after drawing a connection
            return;
        }

        // pan — nothing to persist
    }, [entityId, persistCards, persistEdges, selectionRect]);


    // ── wheel (zoom) ────────────────────────────────────────────────
    useEffect(() => {
        const el = hostRef.current;
        if (!el) return;
        const onWheel = (e) => {
            e.preventDefault();
            const rect = el.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            const oldZ = zoomRef.current;
            const dir = e.deltaY < 0 ? 1 : -1;
            const newZ = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, oldZ * (dir > 0 ? ZOOM_FACTOR : 1 / ZOOM_FACTOR)));
            const wx = (mx - panRef.current.x) / oldZ;
            const wy = (my - panRef.current.y) / oldZ;
            panRef.current = { x: mx - wx * newZ, y: my - wy * newZ };
            zoomRef.current = newZ;
            setZoomLevel(newZ);
            apply();
        };
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, []);


    // ── keyboard shortcuts ───────────────────────────────────────────
    useEffect(() => {
        if (!entityId) return;
        const onKeyDown = (e) => {
            const tag = document.activeElement?.tagName;
            const editable = document.activeElement?.isContentEditable;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || editable) return;

            // Space — temporary pan
            if (e.code === 'Space' && !spacePanRef.current) {
                e.preventDefault();
                spacePanRef.current = true;
                prePanModeRef.current = modeRef.current;
                setMode(MODES.PAN);
                return;
            }
            // Escape — cancel edge mode or deselect
            if (e.key === 'Escape') {
                if (modeRef.current === MODES.EDGE || interactionRef.current?.kind === 'edge') {
                    setMode(MODES.SELECT);
                    setPendingEdge(null);
                    setEdgeHoverCardId(null);
                    setAnchorSnap(null);
                    interactionRef.current = null;
                } else {
                    setSelectedCardIds([]);
                    setSelectedEdgeId(null);
                }
                return;
            }
            // Delete/Backspace — remove selected cards or edge
            if (e.key === 'Delete' || e.key === 'Backspace') {
                e.preventDefault();
                const ids = selectedCardIdsRef.current;
                if (ids.length > 0) {
                    deleteSelectedCardsRef.current(ids);
                } else {
                    const eid = selectedEdgeIdRef.current;
                    if (eid) deleteEdgeRef.current(eid);
                }
            }
        };
        const onKeyUp = (e) => {
            if (e.code === 'Space' && spacePanRef.current) {
                spacePanRef.current = false;
                setMode(prePanModeRef.current);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
        };
    }, [entityId]);




    // ── color picker for cards ──────────────────────────────────────
    const openColorMenu = useCallback((cardId, e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('color-selection-menu', {
            type: 'color-selection-menu',
            position: { x: e.clientX, y: e.clientY },
            onSelectColor: (colorKey) => onUpdateCard(cardId, { color: colorKey }),
            onRemove: () => onUpdateCard(cardId, { color: null }),
        });
    }, [onUpdateCard]);





    // ── card options menu (triggered from options icon) ─────────────
    const openCardMenu = useCallback((cardId, anchorEvent) => {
        const openMenu = useMenuStore.getState().openRoot;
        setSelectedCardIds(prev => prev.includes(cardId) ? prev : [cardId]);

        const card = useEntitiesStore.getState().byId[entityId]?.data?.canvasCards?.find(c => c.id === cardId);
        const isLocked = card?.locked ?? false;
        const _isShape = isShapeCard(card?.type);

        const onDelete = () => {
            deleteCard(cardId);
            useMenuStore.getState().closeGroup('custom-menu');
        };
        const onToggleLock = () => {
            onUpdateCard(cardId, { locked: !isLocked });
            useMenuStore.getState().closeGroup('custom-menu');
        };
        const onOpenStyle = () => {
            useMenuStore.getState().closeGroup('custom-menu');
            openMenu('card-style-menu', {
                type: 'card-style-menu',
                position: { x: anchorEvent.clientX, y: anchorEvent.clientY },
                cardId,
                entityId,
                isShape: _isShape,
                updateCard: onUpdateCard,
            });
        };

        // If multiple are selected, offer bulk actions
        const currentIds = selectedCardIdsRef.current;
        const isMultiSelect = currentIds.length > 1 && currentIds.includes(cardId);

        const sections = [
            {
                bottomBorder: true,
                options: [
                    { label: 'Card Style', icon: 'palette', action: onOpenStyle },
                    { label: isLocked ? 'Unlock Card' : 'Lock Card', icon: isLocked ? 'lock_open' : 'lock', action: onToggleLock },
                ]
            },
        ];

        if (isMultiSelect) {
            sections.push({
                bottomBorder: true,
                options: [
                    { label: `Delete Selected (${currentIds.length})`, icon: 'delete', color: colors?.red,
                      action: () => deleteSelectedCards(currentIds) },
                ],
            });
        }

        sections.push({
            bottomBorder: false,
            options: [
                { label: 'Delete Card', icon: 'delete', color: colors?.red, action: onDelete },
            ]
        });

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: { x: anchorEvent.clientX, y: anchorEvent.clientY },
            sections,
        });
    }, [colors, deleteCard, deleteSelectedCards, onUpdateCard, entityId]);






    // ── context menu ────────────────────────────────────────────────
    const onContextMenu = useCallback((e) => {
        e.preventDefault();
        const el = hostRef.current;
        if (!el) return;
        const w = screenToWorld(e.clientX, e.clientY, el, panRef, zoomRef);
        const cardEl = e.target.closest('[data-card-id]');
        const hit = cardEl
            ? cardsRef.current.find(c => c.id === cardEl.getAttribute('data-card-id')) || null
            : null;
        const openMenu = useMenuStore.getState().openRoot;

        // ── right-click on a card → card menu ───────────────────────
        if (hit) {
            setSelectedEdgeId(null);
            openCardMenu(hit.id, e);
            return;
        }

        // ── right-click on an edge ───────────────────────────────────
        const edgeEl = e.target.closest('[data-edge-id]');
        if (edgeEl) {
            const eid = edgeEl.getAttribute('data-edge-id');
            const edge = edgesRef.current.find(ed => ed.id === eid);
            setSelectedEdgeId(eid);
            setSelectedCardIds([]);

            const curSettings = useEntitiesStore.getState().byId[entityId]?.data?.canvasSettings || createCanvasSettings();
            const effectiveMode = edge?.mode || curSettings.defaultEdgeMode || EDGE_MODES.DYNAMIC;
            const effectiveArrowEnd   = edge?.arrowEnd   ?? curSettings.defaultArrowEnd   ?? true;
            const effectiveArrowStart = edge?.arrowStart ?? curSettings.defaultArrowStart ?? false;

            openMenu('custom-menu', {
                type: 'custom-menu',
                position: { x: e.clientX, y: e.clientY },
                sections: [
                    {
                        bottomBorder: true,
                        options: [
                            { label: 'Dynamic', icon: 'conversion_path',
                              selected: effectiveMode === EDGE_MODES.DYNAMIC && !!edge?.mode,
                              action: () => onUpdateEdge(eid, { mode: EDGE_MODES.DYNAMIC }) },
                            { label: 'Straight', icon: 'trending_flat',
                              selected: effectiveMode === EDGE_MODES.STRAIGHT && !!edge?.mode,
                              action: () => onUpdateEdge(eid, { mode: EDGE_MODES.STRAIGHT }) },
                            { label: 'Anchor', icon: 'hub',
                              selected: effectiveMode === EDGE_MODES.ANCHOR && !!edge?.mode,
                              action: () => onUpdateEdge(eid, { mode: EDGE_MODES.ANCHOR }) },
                        ]
                    },
                    {
                        bottomBorder: true,
                        options: [
                            { label: effectiveArrowStart ? 'Remove Start Arrow' : 'Add Start Arrow',
                              icon: 'arrow_back',
                              action: () => onUpdateEdge(eid, { arrowStart: !effectiveArrowStart }) },
                            { label: effectiveArrowEnd ? 'Remove End Arrow' : 'Add End Arrow',
                              icon: 'arrow_forward',
                              action: () => onUpdateEdge(eid, { arrowEnd: !effectiveArrowEnd }) },
                        ]
                    },
                    {
                        bottomBorder: true,
                        options: DASH_PRESETS.map(p => ({
                            label: p.label, icon: 'line_style',
                            selected: edge?.strokeDasharray === p.value,
                            action: () => onUpdateEdge(eid, { strokeDasharray: p.value }),
                        })),
                    },
                    {
                        bottomBorder: true,
                        options: [
                            { label: 'Set Color', icon: 'palette', action: () => {
                                openMenu('color-selection-menu', {
                                    type: 'color-selection-menu',
                                    position: { x: e.clientX, y: e.clientY },
                                    onSelectColor: (colorKey) => onUpdateEdge(eid, { color: colorKey }),
                                    onRemove: () => onUpdateEdge(eid, { color: null }),
                                });
                            }}
                        ]
                    },
                    {
                        bottomBorder: false,
                        options: [
                            { label: 'Delete Connection', icon: 'delete', color: colors?.red,
                              action: () => { deleteEdge(eid); useMenuStore.getState().closeGroup('custom-menu'); } },
                        ]
                    },
                ],
            });
            return;
        }

        // ── right-click on empty canvas → create menu ────────────────
        const currentSelIds = selectedCardIdsRef.current;
        openMenu('custom-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                {
                    bottomBorder: true,
                    options: [
                        { index: 0, label: 'Add Note',       icon: 'snippet',   action: () => addCardAtWorld(CARD_TYPES.NOTE,      w.x, w.y) },
                        { index: 1, label: 'Add Reference',  icon: 'entity',    action: () => openEntityPicker(w, e) },
                        { index: 2, label: 'Add Image',      icon: 'image',     action: () => addCardAtWorld(CARD_TYPES.IMAGE,     w.x, w.y) },
                        { index: 3, label: 'Add Video',      icon: 'video',     action: () => addCardAtWorld(CARD_TYPES.VIDEO,     w.x, w.y) },
                        { index: 4, label: 'Add Web Embed',  icon: 'web_embed', action: () => addCardAtWorld(CARD_TYPES.WEB,       w.x, w.y) },
                    ]
                },
                {
                    bottomBorder: true,
                    options: [
                        { index: 5, label: 'Add Group', icon: 'folder', action: () => addCardAtWorld(CARD_TYPES.GROUP, w.x, w.y) },
                    ]
                },
                {
                    bottomBorder: currentSelIds.length > 0,
                    options: [
                        { index: 6, label: 'Add Connection', icon: 'arrow_right', action: () => {
                            setMode(MODES.EDGE);
                            useMenuStore.getState().closeAll();
                        }},
                    ]
                },
                ...(currentSelIds.length > 0 ? [{
                    bottomBorder: false,
                    options: [
                        { label: `Delete Selected (${currentSelIds.length})`, icon: 'delete', color: colors?.red,
                          action: () => deleteSelectedCards(currentSelIds) },
                    ]
                }] : []),
            ],
        });
    }, [colors, addCardAtWorld, deleteCard, deleteEdge, onUpdateEdge, onUpdateCard, entityId, setMode, openCardMenu]);



    // ── entity picker for reference cards ───────────────────────────
    const openEntityPicker = useCallback((w, e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('select-entity-menu', {
            type: 'select-entity-menu',
            position: { x: e.clientX, y: e.clientY },
            onSelectEntity: (ent) => {
                addCardAtWorld(CARD_TYPES.REFERENCE, w.x, w.y, { referenceId: ent.id });
                useMenuStore.getState().closeGroup('select-entity-menu');
            },
        });
    }, [addCardAtWorld]);


    // ── drag-and-drop entity onto canvas → reference card ───────────
    const handleCanvasDragOver = useCallback((e) => {
        if (!entityId) return;
        if (e.dataTransfer.types.includes('text/plain')) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        }
    }, [entityId]);

    const handleCanvasDrop = useCallback((e) => {
        if (!entityId) return;
        const raw = e.dataTransfer.getData('text/plain') || '';
        if (!raw.startsWith('entity:')) return;
        e.preventDefault();
        const droppedEntityId = raw.slice('entity:'.length);
        if (!droppedEntityId) return;

        const el = hostRef.current;
        if (!el) return;
        const w = screenToWorld(e.clientX, e.clientY, el, panRef, zoomRef);
        addCardAtWorld(CARD_TYPES.REFERENCE, w.x, w.y, { referenceId: droppedEntityId });
    }, [entityId, addCardAtWorld]);


    // ── stable refs for keyboard handler ────────────────────────────
    const deleteSelectedCardsRef = useRef(deleteSelectedCards);
    deleteSelectedCardsRef.current = deleteSelectedCards;
    const deleteEdgeRef = useRef(deleteEdge);
    deleteEdgeRef.current = deleteEdge;

    // ── double-click empty canvas → add Note ────────────────────────
    const onDoubleClick = useCallback((e) => {
        if (modeRef.current !== MODES.SELECT) return;
        if (e.target.closest('[data-card-id]') || e.target.closest('[data-edge-id]')) return;
        const el = hostRef.current;
        if (!el) return;
        const w = screenToWorld(e.clientX, e.clientY, el, panRef, zoomRef);
        addCardAtWorld(CARD_TYPES.NOTE, w.x - 100, w.y - 35);
    }, [addCardAtWorld]);

    // ── cursor ──────────────────────────────────────────────────────
    const cursor = useMemo(() => {
        if (mode === MODES.PAN) return 'grab';
        return 'crosshair';
    }, [mode]);


    // ── styles ──────────────────────────────────────────────────────
    const workspaceStyle = useMemo(() => ({
        flexGrow: 1,
        overflow: 'hidden',
        position: 'relative',
        cursor,
    }), [cursor]);

    const surfaceStyle = useMemo(() => ({
        position: 'absolute',
        inset: 0,
        background: colors?.bg,
        backgroundImage: `radial-gradient(circle, ${colors?.bg1} ${DOT_RADIUS}px, transparent ${DOT_RADIUS}px)`,
        backgroundSize:  `calc(${DOT_SPACING}px * var(--z, 1)) calc(${DOT_SPACING}px * var(--z, 1))`,
        backgroundPosition: 'var(--cx, 0px) var(--cy, 0px)',
    }), [colors?.bg, colors?.bg1]);

    const worldLayerStyle = useMemo(() => ({
        position: 'absolute',
        inset: 0,
        transformOrigin: '0 0',
        transform: `translate(var(--cx, 0px), var(--cy, 0px)) scale(var(--z, 1))`,
        pointerEvents: 'none',
        cursor: 'crosshair'
    }), []);

    const cardContainerStyle = useMemo(() => ({
        position: 'absolute',
        pointerEvents: 'auto',
    }), []);


    return (
        <Column
            ref={hostRef}
            style={workspaceStyle}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onDoubleClick={onDoubleClick}
            onContextMenu={onContextMenu}
            onDragOver={handleCanvasDragOver}
            onDrop={handleCanvasDrop}
        >
            {!entityId && <NoEntityOpened colors={colors} layoutIndex={layoutIndex} />}
            {entityId && <>
            {/* dot-grid surface */}
            <div style={surfaceStyle} />

            {/* world-space layer (cards + edges) */}
            <div style={worldLayerStyle}>
                {/* edges SVG */}
                <CanvasEdges
                    edges={edges}
                    cardsById={liveCardsById}
                    colors={colors}
                    canvasSettings={canvasSettings}
                    selectedEdgeId={selectedEdgeId}
                    pendingEdge={pendingEdge}
                    liveEndpoint={liveEndpoint}
                    anchorHoverCardId={anchorSnap?.cardId ?? null}
                    anchorSnapPoint={anchorSnap?.point ?? null}
                />

                {/* cards */}
                <div style={cardContainerStyle}>
                    {sortedCards.map(card => (
                        <CanvasCard
                            key={card.id}
                            card={card}
                            colors={colors}
                            selected={selectedSet.has(card.id)}
                            edgeHover={card.id === edgeHoverCardId}
                            edgeMode={mode === MODES.EDGE}
                            onUpdateCard={onUpdateCard}
                            onOpenMenu={openCardMenu}
                        />
                    ))}
                    {selectionRect && (
                        <div style={{
                            position: 'absolute',
                            left: selectionRect.x,
                            top: selectionRect.y,
                            width: selectionRect.width,
                            height: selectionRect.height,
                            border: `1px dashed ${colors?.blue || '#4a9eff'}`,
                            background: `${colors?.blue || '#4a9eff'}18`,
                            pointerEvents: 'none',
                            zIndex: 20,
                        }} />
                    )}
                </div>
            </div>

            {/* toolbar overlay */}
            <CanvasToolbar
                colors={colors}
                showControls={showControls}
                onToggleControls={() => setShowControls(v => !v)}
                showMinimap={showMinimap}
                onToggleMinimap={() => setShowMinimap(v => !v)}
                onZoomToFit={zoomToFit}
            />

            {/* controls panel */}
            {showControls && <CanvasControlsPanel
                colors={colors}
                canvasSettings={canvasSettings}
                onUpdateSettings={persistCanvasSettings}
            />}

            {/* bottom control bar */}
            <CanvasControlBar
                colors={colors}
                mode={mode}
                setMode={setMode}
                addCardAtWorld={addCardAtWorld}
                panRef={panRef}
                zoomRef={zoomRef}
                hostRef={hostRef}
            />
            {showMinimap && (
                <CanvasMinimap
                    cards={cards}
                    colors={colors}
                    panRef={panRef}
                    zoomRef={zoomRef}
                    hostRef={hostRef}
                    applyTransform={apply}
                />
            )}
            </>}
        </Column>
    );
};


// ─── NoEntityOpened ──────────────────────────────────────────────────
const DRAG_MIME   = 'text/plain';
const DRAG_PREFIX = 'entity:';

const NoEntityOpened = ({ colors, layoutIndex }) => {
    const [dragOver, setDragOver] = useState(false);

    const openEntity = useCallback((entityId) => {
        const updateLayout = useStateStore.getState().updateLayout;
        const l = useStateStore.getState().state?.layouts?.[layoutIndex];
        const recent = l?.recentlyOpened ?? [];
        const next = [entityId, ...recent.filter((id) => id !== entityId)].filter(Boolean);
        updateLayout(layoutIndex, { entityId, recentlyOpened: next });
    }, [layoutIndex]);

    const onCreateEntity = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('entity-create', {
            type: 'entity-create',
            position: { x: e.clientX, y: e.clientY },
            onCreateEntity: (newEntity) => openEntity(newEntity.id),
        });
    }, [openEntity]);

    const onCreateByType = useCallback(async (type) => {
        const newEntity = await useEntitiesStore.getState().create({
            name: `New ${capitalize(type)}`,
            type,
        });
        if (newEntity) openEntity(newEntity.id);
    }, [openEntity]);

    const handleDragOver = useCallback((e) => {
        if (e.dataTransfer.types.includes(DRAG_MIME)) {
            e.preventDefault();
            setDragOver(true);
        }
    }, []);

    const handleDragLeave = useCallback(() => setDragOver(false), []);

    const handleDrop = useCallback((e) => {
        e.preventDefault();
        setDragOver(false);
        const raw = e.dataTransfer.getData(DRAG_MIME) || '';
        if (!raw.startsWith(DRAG_PREFIX)) return;
        const entityId = raw.slice(DRAG_PREFIX.length);
        if (entityId) openEntity(entityId);
    }, [openEntity]);

    return (
        <Column
            style={{ flexGrow: 1, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' }}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
            <Column style={{
                alignItems: 'center', gap: 30, padding: 40,
                borderRadius: 10,
                border: dragOver ? `2px dashed ${colors?.fg}` : '2px dashed transparent',
                opacity: dragOver ? 0.9 : 1,
                transition: 'border 0.15s, opacity 0.15s',
            }}>
                <div style={{ fontSize: '1.1em', opacity: 0.7 }}>
                    {dragOver ? 'Drop entity to open' : 'No entity opened'}
                </div>

                <Row style={{ gap: 30, justifyContent: 'center', flexWrap: 'wrap' }}>
                    <CanvasEntityCard type='board' label='Board' colors={colors} onClick={() => onCreateByType('document')} />
                    <CanvasEntityCard type='arc' label='Arc' colors={colors} onClick={() => onCreateByType('chapter')} />
                    <CanvasEntityCard type='canvas' label='Canvas' colors={colors} onClick={() => onCreateByType('journal')} />
                    <CanvasEntityCard type='story' label='Story' colors={colors} onClick={() => onCreateByType('story')} />
                    <CanvasEntityCard type='timeline' label='Timeline' colors={colors} onClick={() => onCreateByType('arc')} />
                </Row>

                <Column style={{ alignItems: 'center', gap: 8 }}>
                    <Icon value='add' size='2em' style={{ borderRadius: 5, padding: '5px 10px' }}
                        bg={colors?.bg2} hvBg={colors?.bg3} onClick={onCreateEntity} />
                    <div style={{ fontSize: '0.85em', opacity: 0.5 }}>More types</div>
                </Column>

                <div style={{ fontSize: '0.85em', opacity: 0.4 }}>
                    or drag an entity here
                </div>
            </Column>
        </Column>
    );
};

const CanvasEntityCard = ({ type, label, colors, onClick }) => {
    const [hover, setHover] = useState(false);

    return (
        <Column
            className='transition'
            style={{
                width: 120, alignItems: 'center', cursor: 'pointer',
                border: `1px solid ${colors?.bg3}`,
                background: hover ? colors?.bg2 : colors?.bg1,
                borderRadius: 5, padding: 10, gap: 4,
            }}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            onClick={onClick}
        >
            <Icon value={type} size='1.8em' fillOnHover={true} selected={hover} />
            <div style={{ fontSize: '0.9em' }}>New {label}</div>
        </Column>
    );
};


// ─── resize math ─────────────────────────────────────────────────────
function computeResize(ix, dx, dy) {
    let { origX: x, origY: y, origW: w, origH: h, handle } = ix;
    if (handle.includes('e')) w = Math.max(MIN_CARD_WIDTH,  w + dx);
    if (handle.includes('w')) { w = Math.max(MIN_CARD_WIDTH, w - dx); x = ix.origX + (ix.origW - w); }
    if (handle.includes('s')) h = Math.max(MIN_CARD_HEIGHT, h + dy);
    if (handle.includes('n')) { h = Math.max(MIN_CARD_HEIGHT, h - dy); y = ix.origY + (ix.origH - h); }
    return { x, y, width: w, height: h };
}

// ─── get group children (spatial containment) ───────────────────────
function getGroupCards(cards, draggedCard) {
    if (draggedCard.type !== CARD_TYPES.GROUP) return null;
    const gx = draggedCard.x;
    const gy = draggedCard.y;
    const gr = draggedCard.x + draggedCard.width;
    const gb = draggedCard.y + draggedCard.height;
    return cards
        .filter(c => c.id !== draggedCard.id && c.type !== CARD_TYPES.GROUP
            && c.x >= gx && c.y >= gy
            && c.x + c.width <= gr && c.y + c.height <= gb)
        .map(c => ({ id: c.id, origX: c.x, origY: c.y }));
}


