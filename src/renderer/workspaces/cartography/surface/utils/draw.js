import * as PIXI from "pixi.js";


/**
 * Convert an array of {x,y} points into a smooth SVG <path> `d` string
 * using Catmull-Rom → cubic-Bézier conversion.
 * Works for open paths (roads) — the curve passes through every point.
 * With only 2 points it falls back to a straight line.
 */
export function pointsToSmoothPath(points) {
  if (!points || points.length < 2) return '';
  if (points.length === 2) {
    return `M${points[0].x},${points[0].y} L${points[1].x},${points[1].y}`;
  }

  const n = points.length;
  let d = `M${points[0].x},${points[0].y}`;

  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(n - 1, i + 2)];

    // Catmull-Rom to cubic Bézier control points
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C${cp1x},${cp1y} ${cp2x},${cp2y} ${p2.x},${p2.y}`;
  }

  return d;
}


/** Render a crisp text label as a PIXI.Text with high internal resolution. Anchor at bottom-center. */
export function createTextLabel(text, fontFamily, opts = {}) {
  const { fontSize = 13, fill = 0xffffff, resolution = 4 } = opts;
  const label = new PIXI.Text({
    text,
    style: {
      fontFamily: fontFamily || 'sans-serif',
      fontSize,
      fontWeight: '600',
      fill,
      dropShadow: {
        alpha: 0.8,
        angle: 0,
        blur: 4,
        distance: 0,
        color: 0x000000,
      },
    },
    resolution,
  });
  label.anchor.set(0.5, 1);
  return label;
}


// ── Collection render helpers ─────────────────────────────────────────────

export function hexToCSS(c) { return '#' + c.toString(16).padStart(6, '0'); }
export function hexToRGBA(c, a) {
  return `rgba(${(c >> 16) & 0xff},${(c >> 8) & 0xff},${c & 0xff},${a})`;
}

/** Pre-render a circle (fill and/or stroke) to a mip-mapped sprite. Anchor at center. */
export function createCircleSprite(radius, { fill, fillAlpha, stroke, strokeWidth } = {}) {
  const S = 1;
  const r  = radius * S;
  const sw = (strokeWidth ?? 0) * S;
  const dim = Math.ceil((radius + (strokeWidth ?? 0) + 1) * 2 * S);

  const canvas = new OffscreenCanvas(dim, dim);
  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  ctx.arc(dim / 2, dim / 2, r, 0, Math.PI * 2);
  if (fill != null) {
    ctx.fillStyle = fillAlpha != null && fillAlpha < 1 ? hexToRGBA(fill, fillAlpha) : hexToCSS(fill);
    ctx.fill();
  }
  if (stroke != null && sw > 0) {
    ctx.strokeStyle = hexToCSS(stroke);
    ctx.lineWidth = sw;
    ctx.stroke();
  }

  const source = new PIXI.ImageSource({ resource: canvas, scaleMode: 'linear', autoGenerateMipmaps: true });
  const sprite = new PIXI.Sprite(new PIXI.Texture({ source }));
  sprite.anchor.set(0.5, 0.5);
  sprite.width  = dim / S;
  sprite.height = dim / S;
  return sprite;
};






export function createPinSprite(radius, { fill, fillAlpha, stroke, strokeWidth } = {}) {
  const S  = 1;
  const r  = radius * S;
  const tipDist = radius * 2 * S;
  const sw = (strokeWidth ?? 0) * S;
  const pad = sw + 2 * S;

  const w  = Math.ceil((r + pad) * 2);
  const h  = Math.ceil(tipDist + r + pad * 2);
  const ox = w / 2;
  const oy = h - pad;
  const ccy = oy - tipDist;

  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const a = Math.asin(r / tipDist);

  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ox + Math.sin(a) * r, ccy + Math.cos(a) * r);
  ctx.arc(ox, ccy, r, Math.PI / 2 - a, -(Math.PI + Math.PI / 2 - a), true);
  ctx.lineTo(ox, oy);
  ctx.closePath();

  if (fill != null) {
    ctx.fillStyle = fillAlpha != null && fillAlpha < 1 ? hexToRGBA(fill, fillAlpha) : hexToCSS(fill);
    ctx.fill();
  }
  if (stroke != null && sw > 0) {
    ctx.strokeStyle = hexToCSS(stroke);
    ctx.lineWidth = sw;
    ctx.stroke();
  }

  const source = new PIXI.ImageSource({ resource: canvas, scaleMode: 'linear', autoGenerateMipmaps: true });
  const sprite = new PIXI.Sprite(new PIXI.Texture({ source }));
  sprite.anchor.set(ox / w, oy / h);
  sprite.width  = w / S;
  sprite.height = h / S;
  return sprite;
}




export function createSquareSprite(size, { fill, fillAlpha, stroke, strokeWidth } = {}) {
  const S   = 1;
  const s   = size * S;
  const sw  = (strokeWidth ?? 0) * S;
  const pad = sw + 2;
  const dim = Math.ceil(s + pad * 2);

  const canvas = new OffscreenCanvas(dim, dim);
  const ctx = canvas.getContext('2d');
  const offset = (dim - s) / 2;

  if (fill != null) {
    ctx.fillStyle = fillAlpha != null && fillAlpha < 1 ? hexToRGBA(fill, fillAlpha) : hexToCSS(fill);
    ctx.fillRect(offset, offset, s, s);
  }
  if (stroke != null && sw > 0) {
    ctx.strokeStyle = hexToCSS(stroke);
    ctx.lineWidth = sw;
    ctx.strokeRect(offset, offset, s, s);
  }

  const source = new PIXI.ImageSource({ resource: canvas, scaleMode: 'linear', autoGenerateMipmaps: true });
  const sprite = new PIXI.Sprite(new PIXI.Texture({ source }));
  sprite.anchor.set(0.5, 0.5);
  sprite.width  = dim / S;
  sprite.height = dim / S;
  return sprite;
};



export function createDiamondSprite(size, { fill, fillAlpha, stroke, strokeWidth } = {}) {
  const S    = 1;
  const s    = size * S;
  const sw   = (strokeWidth ?? 0) * S;
  const pad  = sw + 2;
  const dim  = Math.ceil(s + pad * 2);
  const cx   = dim / 2;
  const cy   = dim / 2;
  const half = s / 2;

  const canvas = new OffscreenCanvas(dim, dim);
  const ctx = canvas.getContext('2d');

  ctx.beginPath();
  ctx.moveTo(cx, cy - half);   // top
  ctx.lineTo(cx + half, cy);   // right
  ctx.lineTo(cx, cy + half);   // bottom
  ctx.lineTo(cx - half, cy);   // left
  ctx.closePath();

  if (fill != null) {
    ctx.fillStyle = fillAlpha != null && fillAlpha < 1 ? hexToRGBA(fill, fillAlpha) : hexToCSS(fill);
    ctx.fill();
  }
  if (stroke != null && sw > 0) {
    ctx.strokeStyle = hexToCSS(stroke);
    ctx.lineWidth = sw;
    ctx.stroke();
  }

  const source = new PIXI.ImageSource({ resource: canvas, scaleMode: 'linear', autoGenerateMipmaps: true });
  const sprite = new PIXI.Sprite(new PIXI.Texture({ source }));
  sprite.anchor.set(0.5, 0.5);
  sprite.width  = dim / S;
  sprite.height = dim / S;
  return sprite;
};








export function createLocationMarker(format = 'pin') {
  switch (format) {
    case 'pin':
      return createPinSprite(7, { fill: 0x000000, stroke: 0xffffff, strokeWidth: 2 });
    case 'circle':
      return createCircleSprite(8, { fill: 0x000000, stroke: 0xffffff, strokeWidth: 2 });
    case 'square':
      return createSquareSprite(14, { fill: 0x000000, stroke: 0xffffff, strokeWidth: 2 });
    case 'diamond':
      return createDiamondSprite(18, { fill: 0x000000, stroke: 0xffffff, strokeWidth: 2 });
    default:
      return createCircleSprite(8, { fill: 0x000000, stroke: 0xffffff, strokeWidth: 2 });
  }
};













export function createRegionGraphic(points, color, opacity) {
  if (!points || points.length < 3) return null;
  const c  = color ?? 0x3498db;
  const a  = opacity ?? 0.2;
  const sw = 2;
  const S  = 2;   // oversample factor

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = sw + 1;
  const w = Math.ceil((maxX - minX + pad * 2) * S);
  const h = Math.ceil((maxY - minY + pad * 2) * S);
  if (w <= 0 || h <= 0 || w > 8192 || h > 8192) {
    // Fallback for very large regions
    const g = new PIXI.Graphics();
    g.poly(points.flatMap((p) => [p.x, p.y]), true)
      .fill({ color: c, alpha: a }).stroke({ color: c, width: sw });
    return g;
  }
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  ctx.moveTo((points[0].x - minX + pad) * S, (points[0].y - minY + pad) * S);
  for (let i = 1; i < points.length; i++)
    ctx.lineTo((points[i].x - minX + pad) * S, (points[i].y - minY + pad) * S);
  ctx.closePath();
  ctx.fillStyle = hexToRGBA(c, a);
  ctx.fill();
  ctx.strokeStyle = hexToCSS(c);
  ctx.lineWidth = sw * S;
  ctx.stroke();

  const source = new PIXI.ImageSource({ resource: canvas, scaleMode: 'linear', autoGenerateMipmaps: true });
  const sprite = new PIXI.Sprite(new PIXI.Texture({ source }));
  sprite.position.set(minX - pad, minY - pad);
  sprite.width  = w / S;
  sprite.height = h / S;
  return sprite;
};








export function createPathGraphic(points, color, width) {
  if (!points || points.length < 2) return null;
  const c  = color ?? 0x2ecc71;
  const sw = width ?? 3;
  const S  = 2;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = sw + 1;
  const w = Math.ceil((maxX - minX + pad * 2) * S);
  const h = Math.ceil((maxY - minY + pad * 2) * S);
  if (w <= 0 || h <= 0 || w > 8192 || h > 8192) {
    const g = new PIXI.Graphics();
    g.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) g.lineTo(points[i].x, points[i].y);
    g.stroke({ color: c, width: sw });
    return g;
  }
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  ctx.moveTo((points[0].x - minX + pad) * S, (points[0].y - minY + pad) * S);
  for (let i = 1; i < points.length; i++)
    ctx.lineTo((points[i].x - minX + pad) * S, (points[i].y - minY + pad) * S);
  ctx.strokeStyle = hexToCSS(c);
  ctx.lineWidth = sw * S;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  const source = new PIXI.ImageSource({ resource: canvas, scaleMode: 'linear', autoGenerateMipmaps: true });
  const sprite = new PIXI.Sprite(new PIXI.Texture({ source }));
  sprite.position.set(minX - pad, minY - pad);
  sprite.width  = w / S;
  sprite.height = h / S;
  return sprite;
};

