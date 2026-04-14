/**
 * @typedef {{ x: number; y: number; w: number; h: number }} Rect
 */

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function pointInRect(px, py, rect) {
  return (
    px >= rect.x &&
    px <= rect.x + rect.w &&
    py >= rect.y &&
    py <= rect.y + rect.h
  );
}

export function closestPointOnRect(px, py, rect) {
  return {
    x: clamp(px, rect.x, rect.x + rect.w),
    y: clamp(py, rect.y, rect.y + rect.h),
  };
}

function isInsideRect(px, py, rect) {
  return (
    px >= rect.x &&
    px <= rect.x + rect.w &&
    py >= rect.y &&
    py <= rect.y + rect.h
  );
}

export function overlapCircleRect(cx, cy, r, rect) {
  if (isInsideRect(cx, cy, rect)) return true;
  const p = closestPointOnRect(cx, cy, rect);
  const dx = cx - p.x;
  const dy = cy - p.y;
  return dx * dx + dy * dy < r * r;
}

/**
 * If the circle overlaps the AABB, push the center out along the shortest escape axis.
 * @returns {{ x: number; y: number }}
 */
export function resolveCircleRect(cx, cy, r, rect) {
  if (!overlapCircleRect(cx, cy, r, rect)) return { x: cx, y: cy };

  if (isInsideRect(cx, cy, rect)) {
    const left = cx - rect.x;
    const right = rect.x + rect.w - cx;
    const top = cy - rect.y;
    const bottom = rect.y + rect.h - cy;
    const minPen = Math.min(left, right, top, bottom);
    if (minPen === left) return { x: rect.x - r, y: cy };
    if (minPen === right) return { x: rect.x + rect.w + r, y: cy };
    if (minPen === top) return { x: cx, y: rect.y - r };
    return { x: cx, y: rect.y + rect.h + r };
  }

  const p = closestPointOnRect(cx, cy, rect);
  const dx = cx - p.x;
  const dy = cy - p.y;
  const distSq = dx * dx + dy * dy;
  const dist = Math.sqrt(Math.max(distSq, 1e-8));
  return { x: p.x + (dx / dist) * r, y: p.y + (dy / dist) * r };
}

export function resolveCircleRects(cx, cy, r, rects) {
  let x = cx;
  let y = cy;
  for (const rect of rects) {
    const resolved = resolveCircleRect(x, y, r, rect);
    x = resolved.x;
    y = resolved.y;
  }
  return { x, y };
}

/**
 * Squared distance from P to the segment AB.
 */
export function distSqPointToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq < 1e-12) return apx * apx + apy * apy;
  let t = (apx * abx + apy * aby) / abLenSq;
  t = clamp(t, 0, 1);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}

/**
 * Liang–Barsky clipping: true if the segment from (x0,y0) to (x1,y1) intersects the closed AABB.
 */
export function segmentIntersectsRect(x0, y0, x1, y1, rect) {
  const xmin = rect.x;
  const xmax = rect.x + rect.w;
  const ymin = rect.y;
  const ymax = rect.y + rect.h;
  let u1 = 0;
  let u2 = 1;
  const dx = x1 - x0;
  const dy = y1 - y0;

  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > u2) return false;
      if (r > u1) u1 = r;
    } else {
      if (r < u1) return false;
      if (r < u2) u2 = r;
    }
    return true;
  };

  if (!clip(-dx, x0 - xmin)) return false;
  if (!clip(dx, xmax - x0)) return false;
  if (!clip(-dy, y0 - ymin)) return false;
  if (!clip(dy, ymax - y0)) return false;
  return u1 < u2 && u2 > 0 && u1 < 1;
}
