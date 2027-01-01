export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface SafeAreaOptions {
  viewportWidth: number;
  viewportHeight: number;
  widgetWidth: number;
  widgetHeight: number;
  protectedRects: Rect[];
  cursor?: Point | null;
  edgeMargin?: number;
  headerSafeTop?: number;
  bottomSafe?: number;
  protectedPadding?: number;
  cursorAvoidRadius?: number;
}

export function overlapArea(a: Rect, b: Rect): number {
  const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return ox * oy;
}

export function expandRect(r: Rect, pad: number): Rect {
  return {
    left: r.left - pad,
    top: r.top - pad,
    right: r.right + pad,
    bottom: r.bottom + pad,
  };
}

export function clampPoint(
  pos: Point,
  viewportWidth: number,
  viewportHeight: number,
  widgetWidth: number,
  widgetHeight: number,
  edgeMargin = 16,
  headerSafeTop = 84,
  bottomSafe = 20,
): Point {
  const maxX = Math.max(edgeMargin, viewportWidth - widgetWidth - edgeMargin);
  const maxY = Math.max(headerSafeTop, viewportHeight - widgetHeight - bottomSafe);
  return {
    x: Math.min(maxX, Math.max(edgeMargin, pos.x)),
    y: Math.min(maxY, Math.max(headerSafeTop, pos.y)),
  };
}

export function candidateToRect(pos: Point, width: number, height: number): Rect {
  return {
    left: pos.x,
    top: pos.y,
    right: pos.x + width,
    bottom: pos.y + height,
  };
}

export function totalProtectedOverlap(
  pos: Point,
  width: number,
  height: number,
  protectedRects: Rect[],
  pad = 8,
): number {
  const box = candidateToRect(pos, width, height);
  let total = 0;
  for (const raw of protectedRects) {
    total += overlapArea(box, expandRect(raw, pad));
  }
  return total;
}

/**
 * Generates candidate positions around the perimeter of the viewport and
 * returns only safe areas with zero overlap against protected exam elements
 * (and away from the active cursor when provided).
 */
export function detectSafeAreas(options: SafeAreaOptions): Point[] {
  const {
    viewportWidth: vw,
    viewportHeight: vh,
    widgetWidth: w,
    widgetHeight: h,
    protectedRects,
    cursor = null,
    edgeMargin = 16,
    headerSafeTop = 84,
    bottomSafe = 20,
    protectedPadding = 8,
    cursorAvoidRadius = 90,
  } = options;

  const maxX = Math.max(edgeMargin, vw - w - edgeMargin);
  const maxY = Math.max(headerSafeTop, vh - h - bottomSafe);
  const usableH = Math.max(0, maxY - headerSafeTop);

  // Sample a varied perimeter grid (upper/lower corners & safe side areas)
  const rawCandidates: Point[] = [
    // Left gutter (upper-left to lower-left)
    { x: edgeMargin, y: headerSafeTop },
    { x: edgeMargin, y: headerSafeTop + usableH * 0.28 },
    { x: edgeMargin, y: headerSafeTop + usableH * 0.58 },
    { x: edgeMargin, y: maxY },
    // Right gutter (upper-right to lower-right)
    { x: maxX, y: headerSafeTop },
    { x: maxX, y: headerSafeTop + usableH * 0.28 },
    { x: maxX, y: headerSafeTop + usableH * 0.58 },
    { x: maxX, y: maxY },
    // Bottom horizontal band
    { x: edgeMargin + (maxX - edgeMargin) * 0.22, y: maxY },
    { x: edgeMargin + (maxX - edgeMargin) * 0.5, y: maxY },
    { x: edgeMargin + (maxX - edgeMargin) * 0.78, y: maxY },
  ];

  // Deduplicate clamped candidates
  const unique: Point[] = [];
  for (const raw of rawCandidates) {
    const pt = clampPoint(raw, vw, vh, w, h, edgeMargin, headerSafeTop, bottomSafe);
    if (unique.every((u) => Math.hypot(u.x - pt.x, u.y - pt.y) >= 28)) {
      unique.push(pt);
    }
  }

  const clearOfProtected = unique.filter(
    (pt) => totalProtectedOverlap(pt, w, h, protectedRects, protectedPadding) === 0,
  );

  if (clearOfProtected.length === 0) {
    return [];
  }

  if (!cursor) return clearOfProtected;

  const clearOfCursor = clearOfProtected.filter((pt) => {
    const cx = pt.x + w / 2;
    const cy = pt.y + h / 2;
    return Math.hypot(cx - cursor.x, cy - cursor.y) > cursorAvoidRadius;
  });

  return clearOfCursor.length > 0 ? clearOfCursor : clearOfProtected;
}

/**
 * Picks the next safe position randomly while avoiding the current position and
 * the most recently visited spots (prevents repetitive ping-pong between 2 corners).
 */
export function chooseNextSafeArea(
  safeAreas: Point[],
  current: Point,
  recentHistory: Point[],
  randomFn: () => number = Math.random,
): Point | null {
  if (safeAreas.length === 0) return null;
  if (safeAreas.length === 1) return safeAreas[0] ?? null;

  const farFromCurrent = safeAreas.filter(
    (pt) => Math.hypot(pt.x - current.x, pt.y - current.y) > 40,
  );
  const notRecent = farFromCurrent.filter((pt) =>
    recentHistory.every((prev) => Math.hypot(pt.x - prev.x, pt.y - prev.y) > 40),
  );

  const pool =
    notRecent.length > 0 ? notRecent : farFromCurrent.length > 0 ? farFromCurrent : safeAreas;
  return pool[Math.floor(randomFn() * pool.length)] ?? pool[0] ?? null;
}

/**
 * Fallback position when zero completely clear areas exist (e.g. narrow laptop screen):
 * picks the corner/edge point with the smallest total overlap with protected content.
 */
export function findLeastOverlapPosition(options: SafeAreaOptions): Point {
  const {
    viewportWidth: vw,
    viewportHeight: vh,
    widgetWidth: w,
    widgetHeight: h,
    protectedRects,
    edgeMargin = 16,
    headerSafeTop = 84,
    bottomSafe = 20,
    protectedPadding = 8,
  } = options;

  const corners: Point[] = [
    clampPoint(
      { x: edgeMargin, y: vh - h - bottomSafe },
      vw,
      vh,
      w,
      h,
      edgeMargin,
      headerSafeTop,
      bottomSafe,
    ),
    clampPoint(
      { x: vw - w - edgeMargin, y: vh - h - bottomSafe },
      vw,
      vh,
      w,
      h,
      edgeMargin,
      headerSafeTop,
      bottomSafe,
    ),
    clampPoint(
      { x: edgeMargin, y: headerSafeTop + (vh - headerSafeTop - h) * 0.6 },
      vw,
      vh,
      w,
      h,
      edgeMargin,
      headerSafeTop,
      bottomSafe,
    ),
  ];

  let best = corners[0] as Point;
  let bestScore = totalProtectedOverlap(best, w, h, protectedRects, protectedPadding);
  for (let i = 1; i < corners.length; i += 1) {
    const candidate = corners[i] as Point;
    const score = totalProtectedOverlap(candidate, w, h, protectedRects, protectedPadding);
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}
