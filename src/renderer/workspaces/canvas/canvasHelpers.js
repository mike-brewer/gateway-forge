import { ID } from "../../utils/helpers";


// ─── card type constants ─────────────────────────────────────────────
export const CARD_TYPES = {
    REFERENCE:     'reference',
    NOTE:          'note',
    IMAGE:         'image',
    VIDEO:         'video',
    WEB:           'web',
    GROUP:         'group',
};

// ─── default dimensions per type ─────────────────────────────────────
const DEFAULT_SIZES = {
    [CARD_TYPES.REFERENCE]:     { width: 220, height: 140 },
    [CARD_TYPES.NOTE]:          { width: 240, height: 160 },
    [CARD_TYPES.IMAGE]:         { width: 260, height: 200 },
    [CARD_TYPES.VIDEO]:         { width: 320, height: 220 },
    [CARD_TYPES.WEB]:           { width: 400, height: 300 },
    [CARD_TYPES.GROUP]:         { width: 400, height: 300 },
};

export const MIN_CARD_WIDTH  = 120;
export const MIN_CARD_HEIGHT = 60;


// ─── factory ─────────────────────────────────────────────────────────
export function createCard(type, x, y, extra = {}) {
    const size = DEFAULT_SIZES[type] || { width: 200, height: 140 };
    const isShape = false;
    return {
        id: `card-${ID()}`,
        type,
        x,
        y,
        width:  extra.width  ?? size.width,
        height: extra.height ?? size.height,
        color: null,
        groupId: null,
        locked: false,
        ...extra,
        // type-specific defaults
        ...(type === CARD_TYPES.REFERENCE ? { referenceId: extra.referenceId ?? null } : {}),
        ...(type === CARD_TYPES.NOTE      ? { content: extra.content ?? '' } : {}),
        ...(type === CARD_TYPES.IMAGE     ? { srcPath: extra.srcPath ?? null } : {}),
        ...(type === CARD_TYPES.VIDEO     ? { url: extra.url ?? '', embedUrl: extra.embedUrl ?? null } : {}),
        ...(type === CARD_TYPES.WEB       ? { url: extra.url ?? '' } : {}),
        ...(type === CARD_TYPES.GROUP     ? { label: extra.label ?? 'Group' } : {}),
        ...(isShape                       ? { label: extra.label ?? '' } : {}),
    };
}


// ─── edge modes ──────────────────────────────────────────────────────
export const EDGE_MODES = {
    DYNAMIC:  'dynamic',
    STRAIGHT: 'straight',
    ANCHOR:   'anchor',
};

export const DASH_PRESETS = [
    { label: 'Solid',     value: 'none' },
    { label: 'Dashed',    value: '6 4' },
    { label: 'Dotted',    value: '2 4' },
    { label: 'Long Dash', value: '12 4' },
];

// ─── edge factory ────────────────────────────────────────────────────
export function createEdge(extra = {}) {
    return {
        id: `edge-${ID()}`,
        fromCardId:      extra.fromCardId ?? null,
        toCardId:        extra.toCardId   ?? null,
        label:           extra.label      ?? '',
        color:           extra.color      ?? null,
        mode:            extra.mode       ?? null,     // null = use canvas default
        strokeDasharray: extra.strokeDasharray ?? null, // null = use canvas default
        arrowStart:      extra.arrowStart ?? null,     // null = use canvas default
        arrowEnd:        extra.arrowEnd   ?? null,     // null = use canvas default
        fromAnchor:      extra.fromAnchor ?? null,     // anchor id string, e.g. 'n', 'se'
        toAnchor:        extra.toAnchor   ?? null,
    };
}

// ─── canvas settings factory ─────────────────────────────────────────
export function createCanvasSettings(extra = {}) {
    return {
        defaultEdgeMode:       extra.defaultEdgeMode       ?? EDGE_MODES.DYNAMIC,
        defaultEdgeDasharray:  extra.defaultEdgeDasharray  ?? null,
        defaultEdgeColor:      extra.defaultEdgeColor      ?? null,
        defaultArrowEnd:       extra.defaultArrowEnd       ?? true,
        defaultArrowStart:     extra.defaultArrowStart     ?? false,
        snapEnabled:           extra.snapEnabled           ?? false,
        snapSize:              extra.snapSize              ?? 20,
    };
}


// ─── CRUD helpers (return new arrays — caller persists) ──────────────
export function addCard(cards, card) {
    return [...cards, card];
}

export function updateCard(cards, cardId, patch) {
    return cards.map(c => c.id === cardId ? { ...c, ...patch } : c);
}

export function removeCard(cards, cardId) {
    return cards.filter(c => c.id !== cardId);
}

export function removeCards(cards, cardIds) {
    const set = new Set(cardIds);
    return cards.filter(c => !set.has(c.id));
}

export function removeEdgesForCards(edges, cardIds) {
    const set = new Set(cardIds);
    return edges.filter(e => !set.has(e.fromCardId) && !set.has(e.toCardId));
}

export function addEdge(edges, edge) {
    return [...edges, edge];
}

export function updateEdge(edges, edgeId, patch) {
    return edges.map(e => e.id === edgeId ? { ...e, ...patch } : e);
}

export function removeEdge(edges, edgeId) {
    return edges.filter(e => e.id !== edgeId);
}


// ─── geometry ────────────────────────────────────────────────────────
export function getCardCenter(card) {
    return { x: card.x + card.width / 2, y: card.y + card.height / 2 };
}

export function getCardRect(card) {
    return {
        left:   card.x,
        top:    card.y,
        right:  card.x + card.width,
        bottom: card.y + card.height,
    };
}

/** Which edge-midpoint of the rect is closest to a given world point? */
export function closestEdgeMidpoint(card, wx, wy) {
    const cx = card.x + card.width  / 2;
    const cy = card.y + card.height / 2;
    const points = [
        { x: cx,                  y: card.y,                side: 'top'    },
        { x: cx,                  y: card.y + card.height,  side: 'bottom' },
        { x: card.x,             y: cy,                    side: 'left'   },
        { x: card.x + card.width, y: cy,                    side: 'right'  },
    ];
    let best = points[0], bestDist = Infinity;
    for (const p of points) {
        const d = (p.x - wx) ** 2 + (p.y - wy) ** 2;
        if (d < bestDist) { best = p; bestDist = d; }
    }
    return best;
}


// ─── edge endpoint resolution ────────────────────────────────────────
/** Resolve the world-space start/end points for an edge, using card anchors when attached. */
export function resolveEdgeEndpoints(edge, cardsById) {
    const fromCard = cardsById[edge.fromCardId];
    const toCard   = cardsById[edge.toCardId];
    if (!fromCard || !toCard) return { x1: 0, y1: 0, x2: 0, y2: 0, side1: null, side2: null };

    // aim toward the other card's center to pick the best side
    const tx = toCard.x + toCard.width / 2;
    const ty = toCard.y + toCard.height / 2;
    const p1 = closestEdgeMidpoint(fromCard, tx, ty);

    const p2 = closestEdgeMidpoint(toCard, p1.x, p1.y);

    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, side1: p1.side, side2: p2.side };
}

/** Straight-line mode: center-to-center with no side info (renders as a straight line). */
export function resolveEdgeEndpointsStraight(edge, cardsById) {
    const fromCard = cardsById[edge.fromCardId];
    const toCard   = cardsById[edge.toCardId];
    if (!fromCard || !toCard) return { x1: 0, y1: 0, x2: 0, y2: 0, side1: null, side2: null };

    const c1 = getCardCenter(fromCard);
    const c2 = getCardCenter(toCard);
    return { x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y, side1: null, side2: null };
}


// ─── YouTube parsing (shared w/ VideoSection) ────────────────────────
function safeTrim(s) { return String(s ?? '').trim(); }

export function parseYouTube(input) {
    const raw = safeTrim(input);
    if (!raw) return { ok: false };

    const idOnly = raw.match(/^[a-zA-Z0-9_-]{11}$/);
    if (idOnly) return { ok: true, kind: 'video', videoId: raw, embedUrl: `https://www.youtube-nocookie.com/embed/${raw}` };

    let url;
    try { url = new URL(raw.includes('://') ? raw : `https://${raw}`); } catch { return { ok: false }; }

    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    const path = url.pathname || '/';
    const sp = url.searchParams;

    const parseStart = () => {
        const t = sp.get('t') || sp.get('start');
        if (!t) return null;
        if (/^\d+$/.test(t)) return Number(t);
        const m = t.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
        if (!m) return null;
        return (Number(m[1] || 0)) * 3600 + (Number(m[2] || 0)) * 60 + Number(m[3] || 0) || null;
    };
    const start = parseStart();
    let videoId = null;

    if (host === 'youtu.be') videoId = (path.split('/').filter(Boolean)[0]) || null;
    if (!videoId && ['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host) && path.startsWith('/watch')) videoId = sp.get('v');
    if (!videoId && host.endsWith('youtube.com') && path.startsWith('/shorts/')) videoId = path.split('/').filter(Boolean)[1] || null;
    if (!videoId && host.endsWith('youtube.com') && path.startsWith('/embed/')) videoId = path.split('/').filter(Boolean)[1] || null;

    const listId = sp.get('list');
    if (videoId && !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) videoId = videoId.slice(0, 11);

    if (videoId) {
        const embed = new URL(`https://www.youtube-nocookie.com/embed/${videoId}`);
        if (start != null) embed.searchParams.set('start', String(start));
        embed.searchParams.set('modestbranding', '1');
        embed.searchParams.set('rel', '0');
        embed.searchParams.set('playsinline', '1');
        return { ok: true, kind: 'video', videoId, listId, start, embedUrl: embed.toString() };
    }
    if (listId) {
        const embed = new URL('https://www.youtube-nocookie.com/embed/videoseries');
        embed.searchParams.set('list', listId);
        embed.searchParams.set('modestbranding', '1');
        embed.searchParams.set('rel', '0');
        embed.searchParams.set('playsinline', '1');
        return { ok: true, kind: 'playlist', listId, start, embedUrl: embed.toString() };
    }
    return { ok: false };
}


// ─── hit-testing ─────────────────────────────────────────────────────
export function hitTestCards(cards, wx, wy) {
    // iterate reverse so topmost (last) card wins; prefer non-group over group
    let groupHit = null;
    for (let i = cards.length - 1; i >= 0; i--) {
        const c = cards[i];
        if (wx >= c.x && wx <= c.x + c.width && wy >= c.y && wy <= c.y + c.height) {
            if (c.type === CARD_TYPES.GROUP) { if (!groupHit) groupHit = c; }
            else return c;
        }
    }
    return groupHit;
}

/** Returns which resize handle (if any) the point is over. Handles are 8px inset from each corner/edge. */
export function hitTestResizeHandle(card, wx, wy, handleSize = 8) {
    const r = getCardRect(card);
    const onLeft   = wx >= r.left   && wx <= r.left   + handleSize;
    const onRight  = wx >= r.right  - handleSize && wx <= r.right;
    const onTop    = wy >= r.top    && wy <= r.top    + handleSize;
    const onBottom = wy >= r.bottom - handleSize && wy <= r.bottom;

    if (onTop && onLeft)     return 'nw';
    if (onTop && onRight)    return 'ne';
    if (onBottom && onLeft)  return 'sw';
    if (onBottom && onRight) return 'se';
    if (onTop)    return 'n';
    if (onBottom) return 's';
    if (onLeft)   return 'w';
    if (onRight)  return 'e';
    return null;
}


// ─── resize cursor mapping ──────────────────────────────────────────
export const RESIZE_CURSORS = {
    nw: 'nwse-resize', ne: 'nesw-resize',
    sw: 'nesw-resize', se: 'nwse-resize',
    n:  'ns-resize',   s:  'ns-resize',
    w:  'ew-resize',   e:  'ew-resize',
};


// ─── snap to grid ───────────────────────────────────────────────────
export function snapToGrid(val, size) {
    return Math.round(val / size) * size;
}


// ─── anchor points ──────────────────────────────────────────────────
export function getAnchorPoints(card) {
    const { x, y, width, height } = card;
    const cx = x + width  / 2;
    const cy = y + height / 2;
    return [
        // ── cardinal midpoints ──────────────────────────────────────
        { id: 'n',   x: cx,              y: y,               side: 'n'   },
        { id: 'e',   x: x + width,       y: cy,              side: 'e'   },
        { id: 's',   x: cx,              y: y + height,      side: 's'   },
        { id: 'w',   x: x,               y: cy,              side: 'w'   },
        // ── corners ─────────────────────────────────────────────────
        { id: 'ne',  x: x + width,       y: y,               side: 'ne'  },
        { id: 'se',  x: x + width,       y: y + height,      side: 'se'  },
        { id: 'sw',  x: x,               y: y + height,      side: 'sw'  },
        { id: 'nw',  x: x,               y: y,               side: 'nw'  },
        // ── intermediate top/bottom (¼ from center toward corner) ───
        { id: 'nne', x: cx + width  / 4, y: y,               side: 'nne' },
        { id: 'nnw', x: cx - width  / 4, y: y,               side: 'nnw' },
        { id: 'sse', x: cx + width  / 4, y: y + height,      side: 'sse' },
        { id: 'ssw', x: cx - width  / 4, y: y + height,      side: 'ssw' },
        // ── intermediate left/right (¼ from center toward corner) ───
        { id: 'nee', x: x + width,       y: cy - height / 4, side: 'nee' },
        { id: 'see', x: x + width,       y: cy + height / 4, side: 'see' },
        { id: 'nww', x: x,               y: cy - height / 4, side: 'nww' },
        { id: 'sww', x: x,               y: cy + height / 4, side: 'sww' },
    ];
}

/** Find the nearest anchor point on a card to a world-space point. */
export function nearestAnchorPoint(card, wx, wy) {
    const pts = getAnchorPoints(card);
    let best = pts[0], bestDist = Infinity;
    for (const p of pts) {
        const d = (p.x - wx) ** 2 + (p.y - wy) ** 2;
        if (d < bestDist) { best = p; bestDist = d; }
    }
    return best;
}

/** Resolve edge endpoints for ANCHOR mode — endpoints are fixed to stored anchor IDs, never auto-adjusted. */
export function resolveEdgeEndpointsAnchor(edge, cardsById) {
    const fromCard = cardsById[edge.fromCardId];
    const toCard   = cardsById[edge.toCardId];
    if (!fromCard || !toCard) return { x1: 0, y1: 0, x2: 0, y2: 0, side1: null, side2: null };

    const fromPts = getAnchorPoints(fromCard);
    const toPts   = getAnchorPoints(toCard);

    // Use stored anchor ID — fall back to 'e'/'w' as static defaults, never dynamic
    const fromPt = fromPts.find(p => p.id === (edge.fromAnchor || 'e')) ?? fromPts[1];
    const toPt   = toPts.find(p =>  p.id === (edge.toAnchor   || 'w')) ?? toPts[3];

    return { x1: fromPt.x, y1: fromPt.y, x2: toPt.x, y2: toPt.y, side1: fromPt.side, side2: toPt.side };
}

// ─── shared color resolver ─────────────────────────────────────
/** Resolve a color value — could be a hex string or a theme color key. */
export function resolveColor(raw, colors, fallback = null) {
    if (!raw) return fallback;
    if (raw.startsWith('#')) return raw;
    return colors?.[raw] ?? fallback;
}
// ─── shape type detection ───────────────────────────────────────────
export function isShapeCard(_type) {
    return false;
}
