export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Handle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export interface Guide {
  axis: 'x' | 'y';
  /** Position on the guide's own axis (x for a vertical line). */
  pos: number;
  from: number;
  to: number;
}

export function unionRect(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const r of rects) {
    x1 = Math.min(x1, r.x);
    y1 = Math.min(y1, r.y);
    x2 = Math.max(x2, r.x + r.w);
    y2 = Math.max(y2, r.y + r.h);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function rectContains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

export function pointInRect(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

const lines = (a: number, size: number) => [a, a + size / 2, a + size];

function bestSnap(
  mine: number[],
  theirs: number[],
  threshold: number,
): { delta: number; target: number } | null {
  let best: { delta: number; target: number } | null = null;
  for (const m of mine) {
    for (const t of theirs) {
      const delta = t - m;
      if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) {
        best = { delta, target: t };
      }
    }
  }
  return best;
}

/**
 * Snaps the moving rect's edges and center to the edges and centers of nearby
 * candidates. `thresholdPx` is in screen pixels, so the world threshold is
 * `thresholdPx / zoom`.
 */
export function snap(
  moving: Rect,
  candidates: Rect[],
  thresholdPx: number,
  zoom: number,
): { dx: number; dy: number; guides: Guide[] } {
  const threshold = thresholdPx / zoom;
  const xs = candidates.flatMap((c) => lines(c.x, c.w));
  const ys = candidates.flatMap((c) => lines(c.y, c.h));
  const sx = bestSnap(lines(moving.x, moving.w), xs, threshold);
  const sy = bestSnap(lines(moving.y, moving.h), ys, threshold);
  const dx = sx?.delta ?? 0;
  const dy = sy?.delta ?? 0;
  const snapped: Rect = { x: moving.x + dx, y: moving.y + dy, w: moving.w, h: moving.h };
  const guides: Guide[] = [];
  if (sx) {
    const touching = candidates.filter((c) => lines(c.x, c.w).includes(sx.target));
    const span = unionRect([snapped, ...touching])!;
    guides.push({ axis: 'x', pos: sx.target, from: span.y, to: span.y + span.h });
  }
  if (sy) {
    const touching = candidates.filter((c) => lines(c.y, c.h).includes(sy.target));
    const span = unionRect([snapped, ...touching])!;
    guides.push({ axis: 'y', pos: sy.target, from: span.x, to: span.x + span.w });
  }
  return { dx, dy, guides };
}

/**
 * New rect after dragging `handle` by (dx, dy) in the rect's own frame.
 * ponytail: ignores the center shift of rotated nodes; upgrade by resizing in the rotated frame.
 */
export function resizeRect(
  rect: Rect,
  handle: Handle,
  dx: number,
  dy: number,
  keepRatio: boolean,
): Rect {
  const hasW = handle.includes('w');
  const hasE = handle.includes('e');
  const hasN = handle.includes('n');
  const hasS = handle.includes('s');
  let left = hasW ? Math.min(rect.x + dx, rect.x + rect.w - 1) : rect.x;
  let right = hasE ? Math.max(rect.x + rect.w + dx, rect.x + 1) : rect.x + rect.w;
  let top = hasN ? Math.min(rect.y + dy, rect.y + rect.h - 1) : rect.y;
  let bottom = hasS ? Math.max(rect.y + rect.h + dy, rect.y + 1) : rect.y + rect.h;
  let w = right - left;
  let h = bottom - top;

  if (keepRatio && rect.w > 0 && rect.h > 0) {
    const ratio = rect.w / rect.h;
    const horizontal = hasW || hasE;
    const vertical = hasN || hasS;
    if (horizontal && vertical) {
      const scale = Math.max(w / rect.w, h / rect.h);
      w = Math.max(1, rect.w * scale);
      h = Math.max(1, rect.h * scale);
      left = hasW ? rect.x + rect.w - w : rect.x;
      top = hasN ? rect.y + rect.h - h : rect.y;
    } else if (horizontal) {
      h = Math.max(1, w / ratio);
      top = rect.y + (rect.h - h) / 2;
      if (hasW) left = rect.x + rect.w - w;
    } else {
      w = Math.max(1, h * ratio);
      left = rect.x + (rect.w - w) / 2;
      if (hasN) top = rect.y + rect.h - h;
    }
    right = left + w;
    bottom = top + h;
  }
  return { x: left, y: top, w: Math.max(1, right - left), h: Math.max(1, bottom - top) };
}
