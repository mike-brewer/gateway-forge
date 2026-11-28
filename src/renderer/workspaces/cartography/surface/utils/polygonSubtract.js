// src/renderer/workspaces/cartography/surface/utils/polygonSubtract.js
//
// Boolean polygon subtraction: computes A \ B (A minus B).
// Returns an array of polygons (each an array of {x,y} points) since
// subtraction can produce multiple disjoint pieces.
//
// The algorithm:
//  1. Find all intersection points between edges of A and edges of B.
//  2. Build augmented vertex lists for both polygons with intersection
//     points inserted at the correct positions along each edge.
//  3. Walk the boundary of A; when entering B, switch to walking B's
//     boundary (in reverse — the "outside" direction) until exiting B,
//     then resume on A.  Collect the resulting contour(s).
//
// Guarantees that where A's new boundary follows B, the vertices are
// *exactly* B's original vertex coordinates (no floating-point drift).

// ── helpers ──────────────────────────────────────────────────────────────

const EPS = 1e-10;

/** Cross product of two 2D vectors. */
function cross(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

/** Segment–segment intersection.  Returns { t, u, x, y } or null.
 *  t ∈ [0,1] is the parameter along seg1, u ∈ [0,1] along seg2.
 */
function segSeg(p1, p2, p3, p4) {
  const dx1 = p2.x - p1.x, dy1 = p2.y - p1.y;
  const dx2 = p4.x - p3.x, dy2 = p4.y - p3.y;
  const denom = cross(dx1, dy1, dx2, dy2);
  if (Math.abs(denom) < EPS) return null;              // parallel / collinear
  const t = cross(p3.x - p1.x, p3.y - p1.y, dx2, dy2) / denom;
  const u = cross(p3.x - p1.x, p3.y - p1.y, dx1, dy1) / denom;
  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return null;
  return {
    t: Math.max(0, Math.min(1, t)),
    u: Math.max(0, Math.min(1, u)),
    x: p1.x + t * dx1,
    y: p1.y + t * dy1,
  };
}

/** Ray-casting point-in-polygon (same algo as utils.js). */
function pointInPolygon(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x, yi = pts[i].y;
    const xj = pts[j].x, yj = pts[j].y;
    if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/** Signed area of a simple polygon (positive = CCW, negative = CW). */
function signedArea(pts) {
  let area = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    area += (pts[j].x - pts[i].x) * (pts[j].y + pts[i].y);
  }
  return area / 2;
}

/** Ensure polygon points are in counter-clockwise order. */
function ensureCCW(pts) {
  return signedArea(pts) > 0 ? [...pts].reverse() : pts;
}

/** Ensure polygon points are in clockwise order. */
function ensureCW(pts) {
  return signedArea(pts) < 0 ? [...pts].reverse() : pts;
}

/** Distance² between two points. */
function dist2(a, b) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

/** Check if two points are essentially the same. */
function samePoint(a, b) {
  return dist2(a, b) < EPS * EPS;
}

// ── Weiler–Atherton-style polygon subtraction ────────────────────────────

/**
 * Compute the polygon(s) resulting from subtracting `clipPoly` from
 * `subjectPoly`.  Both inputs are arrays of {x,y} points describing
 * simple (non-self-intersecting) polygons.
 *
 * Returns an array of result polygons.  Each result polygon is an array
 * of {x,y} points.  If A and B don't overlap the original A is returned
 * unchanged.  If B fully contains A, an empty array is returned.
 *
 * @param {Array<{x:number,y:number}>} subjectPoly  – Region A
 * @param {Array<{x:number,y:number}>} clipPoly     – Region B
 * @returns {Array<Array<{x:number,y:number}>>}
 */
export function subtractPolygon(subjectPoly, clipPoly) {
  if (!subjectPoly?.length || !clipPoly?.length) return [subjectPoly || []];

  // Normalize both to CCW winding
  const A = ensureCCW(subjectPoly);
  const B = ensureCCW(clipPoly);

  // ── Step 1: Build augmented vertex lists ────────────────────────────

  // For each edge of A (and B), collect intersection points sorted by t (u).
  // Each augmented list entry: { x, y, isIntersection, entering, partner, visited }
  // `partner` links an intersection node in A to its twin in B (and vice versa).

  const intersections = [];

  // edgeIntersections[polyIdx][edgeIdx] = [{t/u, ix}]
  const aEdgeHits = A.map(() => []);
  const bEdgeHits = B.map(() => []);

  for (let i = 0; i < A.length; i++) {
    const a1 = A[i], a2 = A[(i + 1) % A.length];
    for (let j = 0; j < B.length; j++) {
      const b1 = B[j], b2 = B[(j + 1) % B.length];
      const hit = segSeg(a1, a2, b1, b2);
      if (!hit) continue;
      // Skip intersections that are at exact endpoints of both segments 
      // (they'll be handled as regular vertices)
      if ((hit.t < EPS || hit.t > 1 - EPS) && (hit.u < EPS || hit.u > 1 - EPS)) continue;

      const ix = { x: hit.x, y: hit.y, isIntersection: true, entering: false, partner: null, visited: false };
      const iy = { x: hit.x, y: hit.y, isIntersection: true, entering: false, partner: null, visited: false };
      ix.partner = iy;
      iy.partner = ix;
      aEdgeHits[i].push({ t: hit.t, node: ix });
      bEdgeHits[j].push({ t: hit.u, node: iy });
      intersections.push(ix);
    }
  }

  // ── No intersections: check containment ─────────────────────────────
  if (intersections.length === 0) {
    // Check if A is fully inside B
    if (pointInPolygon(A[0].x, A[0].y, B)) {
      return [];  // B fully covers A
    }
    // Check if B is fully inside A  
    if (pointInPolygon(B[0].x, B[0].y, A)) {
      // B is a hole inside A — return A with the hole cut out
      // For simplicity, use the Sutherland-Hodgman fallback
      return [createHoleSubtraction(A, B)];
    }
    // No overlap at all
    return [subjectPoly.map(p => ({ ...p }))];
  }

  // ── Step 2: Build augmented linked lists ────────────────────────────

  function buildAugmented(poly, edgeHits) {
    const nodes = [];
    for (let i = 0; i < poly.length; i++) {
      const vertNode = {
        x: poly[i].x,
        y: poly[i].y,
        isIntersection: false,
        entering: false,
        partner: null,
        visited: false,
        next: null,
        prev: null,
      };
      nodes.push(vertNode);
      // Insert intersection nodes sorted by t along this edge
      const hits = edgeHits[i].sort((a, b) => a.t - b.t);
      for (const h of hits) {
        h.node.prev = null;
        nodes.push(h.node);
      }
    }
    // Link nodes in circular doubly-linked list
    for (let i = 0; i < nodes.length; i++) {
      nodes[i].next = nodes[(i + 1) % nodes.length];
      nodes[i].prev = nodes[(i - 1 + nodes.length) % nodes.length];
    }
    return nodes;
  }

  const aNodes = buildAugmented(A, aEdgeHits);
  const bNodes = buildAugmented(B, bEdgeHits);

  // ── Step 3: Classify intersection nodes as entering or exiting ──────
  // "Entering" means: walking along A's boundary, we are entering the
  // interior of B at this intersection point.

  for (const node of aNodes) {
    if (!node.isIntersection) continue;
    // Check if the midpoint just after this intersection (on A's next edge) is inside B
    const nextOnA = node.next;
    const midX = (node.x + nextOnA.x) / 2;
    const midY = (node.y + nextOnA.y) / 2;
    const entering = pointInPolygon(midX, midY, B);
    node.entering = entering;
    node.partner.entering = !entering;  // on B's list, the sense is reversed
  }

  // ── Step 4: Walk to produce result polygons ─────────────────────────
  // For subtraction (A \ B): start at exiting intersections (leaving B),
  // walk along A (forward / CCW) until hitting an entering intersection,
  // then switch to B and walk BACKWARDS (CW) to trace the cut boundary,
  // until hitting a B intersection whose partner on A is an exiting node,
  // then switch back to A, etc.

  const results = [];

  for (const startNode of aNodes) {
    if (!startNode.isIntersection || startNode.entering || startNode.visited) continue;

    const poly = [];
    let current = startNode;
    let onA = true;
    let safety = (aNodes.length + bNodes.length) * 2 + 100;

    do {
      current.visited = true;
      if (current.partner) current.partner.visited = true;

      poly.push({ x: current.x, y: current.y });

      if (onA) {
        // Walk along A forward (CCW)
        current = current.next;
        while (current !== startNode && !current.isIntersection && --safety > 0) {
          poly.push({ x: current.x, y: current.y });
          current = current.next;
        }
        if (current === startNode || safety <= 0) break;
        // Hit an intersection — should be "entering" B
        current.visited = true;
        current.partner.visited = true;
        poly.push({ x: current.x, y: current.y });
        // Switch to B — walk B's boundary BACKWARDS (CW) to trace the cut
        current = current.partner;
        onA = false;
      } else {
        // Walk along B BACKWARDS (prev = CW direction for a CCW polygon)
        current = current.prev;
        while (current !== startNode && !current.isIntersection && --safety > 0) {
          // These are B's original vertices — use them exactly
          poly.push({ x: current.x, y: current.y });
          current = current.prev;
        }
        if (safety <= 0) break;
        if (current.isIntersection) {
          current.visited = true;
          if (current.partner) current.partner.visited = true;
          poly.push({ x: current.x, y: current.y });
          // Switch back to A via the partner
          current = current.partner || current;
          onA = true;
        }
      }
    } while (current !== startNode && --safety > 0);

    if (poly.length >= 3) {
      // De-duplicate consecutive identical points
      const cleaned = [poly[0]];
      for (let i = 1; i < poly.length; i++) {
        if (!samePoint(poly[i], cleaned[cleaned.length - 1])) {
          cleaned.push(poly[i]);
        }
      }
      // Also check first vs last
      if (cleaned.length > 1 && samePoint(cleaned[0], cleaned[cleaned.length - 1])) {
        cleaned.pop();
      }
      if (cleaned.length >= 3) {
        results.push(cleaned);
      }
    }
  }

  // If Weiler-Atherton didn't produce results (edge cases), fall back
  if (results.length === 0) {
    // Check containment again
    if (pointInPolygon(A[0].x, A[0].y, B)) {
      return [];
    }
    // B might be fully inside A
    if (pointInPolygon(B[0].x, B[0].y, A)) {
      return [createHoleSubtraction(A, B)];
    }
    // Return original unchanged
    return [subjectPoly.map(p => ({ ...p }))];
  }

  return results;
}

/**
 * Simple hole-cutting when B is fully inside A.
 * Finds the closest pair of points between A and B, and creates a single
 * polygon that traces A → bridge to B → traces B in reverse → bridge back.
 * This produces a valid simple polygon with the hole connected via a seam.
 */
function createHoleSubtraction(A, B) {
  // Ensure A is CCW and B is CW (hole)
  const outerA = ensureCCW(A);
  const innerB = ensureCW(B);

  // Find closest point pair between A and B
  let bestDist = Infinity;
  let bestI = 0, bestJ = 0;
  for (let i = 0; i < outerA.length; i++) {
    for (let j = 0; j < innerB.length; j++) {
      const d = dist2(outerA[i], innerB[j]);
      if (d < bestDist) {
        bestDist = d;
        bestI = i;
        bestJ = j;
      }
    }
  }

  // Build the result: A[bestI] → ... → A[bestI] → bridge → B[bestJ] → ... → B[bestJ] → bridge back
  const result = [];

  // Walk A starting from bestI
  for (let k = 0; k <= outerA.length; k++) {
    const idx = (bestI + k) % outerA.length;
    result.push({ x: outerA[idx].x, y: outerA[idx].y });
  }

  // Walk B starting from bestJ (CW = reverse of CCW)
  for (let k = 0; k <= innerB.length; k++) {
    const idx = (bestJ + k) % innerB.length;
    // Use exact B coordinates
    result.push({ x: innerB[idx].x, y: innerB[idx].y });
  }

  return result;
}

/**
 * Convenience wrapper: takes two region items (with anchor x,y and relative
 * points arrays) and returns the subtracted absolute-coordinate polygons.
 *
 * @param {{x:number, y:number, points:Array<{x:number,y:number}>}} regionA
 * @param {{x:number, y:number, points:Array<{x:number,y:number}>}} regionB
 * @returns {Array<Array<{x:number,y:number}>>}  absolute-coordinate result polygons
 */
export function subtractRegions(regionA, regionB) {
  // Convert relative points to absolute (world-space)
  const absA = (regionA.points || []).map(p => ({
    x: p.x + (regionA.x ?? 0),
    y: p.y + (regionA.y ?? 0),
  }));
  const absB = (regionB.points || []).map(p => ({
    x: p.x + (regionB.x ?? 0),
    y: p.y + (regionB.y ?? 0),
  }));

  return subtractPolygon(absA, absB);
}


// ── Polygon Union (Weiler–Atherton) ──────────────────────────────────────

/**
 * Compute the polygon union of two simple (non-self-intersecting) polygons.
 * Returns an array of {x,y} points describing the outer boundary of A ∪ B.
 * If the polygons don't overlap, returns null (caller should keep both separate).
 * If one fully contains the other, returns the larger one.
 *
 * @param {Array<{x:number,y:number}>} polyA
 * @param {Array<{x:number,y:number}>} polyB
 * @returns {Array<{x:number,y:number}>|null}
 */
export function unionPolygon(polyA, polyB) {
  if (!polyA?.length || !polyB?.length) return null;

  const A = ensureCCW(polyA);
  const B = ensureCCW(polyB);

  // ── Step 1: Find all intersection points ────────────────────────────

  const intersections = [];
  const aEdgeHits = A.map(() => []);
  const bEdgeHits = B.map(() => []);

  for (let i = 0; i < A.length; i++) {
    const a1 = A[i], a2 = A[(i + 1) % A.length];
    for (let j = 0; j < B.length; j++) {
      const b1 = B[j], b2 = B[(j + 1) % B.length];
      const hit = segSeg(a1, a2, b1, b2);
      if (!hit) continue;
      if ((hit.t < EPS || hit.t > 1 - EPS) && (hit.u < EPS || hit.u > 1 - EPS)) continue;

      const ix = { x: hit.x, y: hit.y, isIntersection: true, entering: false, partner: null, visited: false };
      const iy = { x: hit.x, y: hit.y, isIntersection: true, entering: false, partner: null, visited: false };
      ix.partner = iy;
      iy.partner = ix;
      aEdgeHits[i].push({ t: hit.t, node: ix });
      bEdgeHits[j].push({ t: hit.u, node: iy });
      intersections.push(ix);
    }
  }

  // ── No intersections: check containment ─────────────────────────────
  if (intersections.length === 0) {
    if (pointInPolygon(A[0].x, A[0].y, B)) return B.map(p => ({ ...p }));  // A inside B
    if (pointInPolygon(B[0].x, B[0].y, A)) return A.map(p => ({ ...p }));  // B inside A
    return null;  // disjoint — no union possible as single polygon
  }

  // ── Step 2: Build augmented linked lists ────────────────────────────

  function buildAugmented(poly, edgeHits) {
    const nodes = [];
    for (let i = 0; i < poly.length; i++) {
      nodes.push({
        x: poly[i].x, y: poly[i].y,
        isIntersection: false, entering: false, partner: null, visited: false,
        next: null, prev: null,
      });
      const hits = edgeHits[i].sort((a, b) => a.t - b.t);
      for (const h of hits) { h.node.prev = null; nodes.push(h.node); }
    }
    for (let i = 0; i < nodes.length; i++) {
      nodes[i].next = nodes[(i + 1) % nodes.length];
      nodes[i].prev = nodes[(i - 1 + nodes.length) % nodes.length];
    }
    return nodes;
  }

  const aNodes = buildAugmented(A, aEdgeHits);
  const bNodes = buildAugmented(B, bEdgeHits);

  // ── Step 3: Classify intersection nodes ─────────────────────────────
  // "entering" = walking along A, we enter B's interior at this point

  for (const node of aNodes) {
    if (!node.isIntersection) continue;
    const nextOnA = node.next;
    const midX = (node.x + nextOnA.x) / 2;
    const midY = (node.y + nextOnA.y) / 2;
    const entering = pointInPolygon(midX, midY, B);
    node.entering = entering;
    node.partner.entering = !entering;
  }

  // ── Step 4: Walk to produce the union polygon ───────────────────────
  // For union: start at a non-entering (exiting) intersection on A — that's
  // where A's boundary leaves B's interior and becomes the outer border.
  // Walk A forward (outside B). At the next intersection (entering B),
  // switch to B and walk B forward (outside A) until hitting an intersection
  // that exits A, then switch back.

  const results = [];

  for (const startNode of aNodes) {
    if (!startNode.isIntersection || startNode.entering || startNode.visited) continue;

    const poly = [];
    let current = startNode;
    let onA = true;
    let safety = (aNodes.length + bNodes.length) * 2 + 100;

    do {
      current.visited = true;
      if (current.partner) current.partner.visited = true;
      poly.push({ x: current.x, y: current.y });

      if (onA) {
        // Walk A forward (outside B)
        current = current.next;
        while (current !== startNode && !current.isIntersection && --safety > 0) {
          poly.push({ x: current.x, y: current.y });
          current = current.next;
        }
        if (current === startNode || safety <= 0) break;
        current.visited = true;
        if (current.partner) current.partner.visited = true;
        poly.push({ x: current.x, y: current.y });
        // Switch to B — walk FORWARD (B's outside boundary)
        current = current.partner;
        onA = false;
      } else {
        // Walk B forward (outside A)
        current = current.next;
        while (current !== startNode && !current.isIntersection && --safety > 0) {
          poly.push({ x: current.x, y: current.y });
          current = current.next;
        }
        if (safety <= 0) break;
        if (current.isIntersection) {
          current.visited = true;
          if (current.partner) current.partner.visited = true;
          poly.push({ x: current.x, y: current.y });
          current = current.partner || current;
          onA = true;
        }
      }
    } while (current !== startNode && --safety > 0);

    if (poly.length >= 3) {
      const cleaned = [poly[0]];
      for (let i = 1; i < poly.length; i++) {
        if (!samePoint(poly[i], cleaned[cleaned.length - 1])) cleaned.push(poly[i]);
      }
      if (cleaned.length > 1 && samePoint(cleaned[0], cleaned[cleaned.length - 1])) cleaned.pop();
      if (cleaned.length >= 3) results.push(cleaned);
    }
  }

  // Return the largest result (by area) as the outer union boundary
  if (results.length === 0) {
    // Fallback: containment check
    if (pointInPolygon(A[0].x, A[0].y, B)) return B.map(p => ({ ...p }));
    if (pointInPolygon(B[0].x, B[0].y, A)) return A.map(p => ({ ...p }));
    return null;
  }

  // Pick the result with the largest absolute area
  let best = results[0];
  let bestArea = Math.abs(signedArea(best));
  for (let i = 1; i < results.length; i++) {
    const a = Math.abs(signedArea(results[i]));
    if (a > bestArea) { best = results[i]; bestArea = a; }
  }

  return best;
}
