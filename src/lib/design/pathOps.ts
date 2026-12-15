// The only module that imports paper.js. It is used headless (no canvas drawing) and is
// reached only from the lazy-loaded editor route, so other routes never download it.
import paper from 'paper/dist/paper-core';
import type { DesignNode } from '../../types/design';
import type { Rect } from './geometry';

export type BoolOp = 'union' | 'difference' | 'intersection' | 'exclude';

/** One anchor; handle fields are offsets from the anchor (0,0 = no handle). */
export interface PathPoint {
  x: number;
  y: number;
  ix: number;
  iy: number;
  ox: number;
  oy: number;
}

export interface SubPath {
  pts: PathPoint[];
  closed: boolean;
}

const KAPPA = 0.5522847498;
const BOOL_SOURCES = new Set(['rect', 'ellipse', 'path', 'bool']);

export const isBooleanSource = (n: Pick<DesignNode, 'type'>) => BOOL_SOURCES.has(n.type);

const pt = (x: number, y: number, ix = 0, iy = 0, ox = 0, oy = 0): PathPoint => ({ x, y, ix, iy, ox, oy });
const hasHandle = (p: PathPoint) => p.ix !== 0 || p.iy !== 0 || p.ox !== 0 || p.oy !== 0;
const num = (v: number) => String(Math.round(v * 1000) / 1000 || 0);

/** Parses M L C Z (absolute or relative) into anchors with handles. */
export function parsePath(d: string): SubPath[] {
  const tokens = d.match(/[MLCZmlcz]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const subs: SubPath[] = [];
  let cur: SubPath | null = null;
  let cx = 0;
  let cy = 0;
  let i = 0;
  let cmd = '';
  const read = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? cx : 0;
    const oy = rel ? cy : 0;
    const up = cmd.toUpperCase();
    if (up === 'Z') {
      if (cur) {
        const first = cur.pts[0];
        const last = cur.pts[cur.pts.length - 1];
        if (cur.pts.length > 1 && last.x === first.x && last.y === first.y) {
          first.ix = last.ix;
          first.iy = last.iy;
          cur.pts.pop();
        }
        cur.closed = true;
        cx = first.x;
        cy = first.y;
        cur = null;
      }
      continue;
    }
    if (up === 'M') {
      cx = read() + ox;
      cy = read() + oy;
      cur = { pts: [pt(cx, cy)], closed: false };
      subs.push(cur);
      cmd = rel ? 'l' : 'L';
    } else if (up === 'L') {
      cx = read() + ox;
      cy = read() + oy;
      if (!cur) {
        cur = { pts: [], closed: false };
        subs.push(cur);
      }
      cur.pts.push(pt(cx, cy));
    } else if (up === 'C') {
      const x1 = read() + ox;
      const y1 = read() + oy;
      const x2 = read() + ox;
      const y2 = read() + oy;
      const x = read() + ox;
      const y = read() + oy;
      if (cur) {
        const prev = cur.pts[cur.pts.length - 1];
        prev.ox = x1 - prev.x;
        prev.oy = y1 - prev.y;
        cur.pts.push(pt(x, y, x2 - x, y2 - y));
      }
      cx = x;
      cy = y;
    } else {
      break;
    }
  }
  return subs.filter((s) => s.pts.length > 0 && s.pts.every((p) => Number.isFinite(p.x + p.y)));
}

function segmentD(a: PathPoint, b: PathPoint): string {
  if (a.ox === 0 && a.oy === 0 && b.ix === 0 && b.iy === 0) return `L${num(b.x)} ${num(b.y)}`;
  return `C${num(a.x + a.ox)} ${num(a.y + a.oy)} ${num(b.x + b.ix)} ${num(b.y + b.iy)} ${num(b.x)} ${num(b.y)}`;
}

export function serializePath(subs: SubPath[]): string {
  return subs
    .filter((s) => s.pts.length > 0)
    .map((s) => {
      const parts = [`M${num(s.pts[0].x)} ${num(s.pts[0].y)}`];
      for (let i = 1; i < s.pts.length; i += 1) parts.push(segmentD(s.pts[i - 1], s.pts[i]));
      if (s.closed) {
        const last = s.pts[s.pts.length - 1];
        const first = s.pts[0];
        if (s.pts.length > 1 && (last.ox !== 0 || last.oy !== 0 || first.ix !== 0 || first.iy !== 0)) {
          parts.push(segmentD(last, first));
        }
        parts.push('Z');
      }
      return parts.join(' ');
    })
    .join(' ');
}

const mapPts = (subs: SubPath[], fn: (p: PathPoint) => PathPoint): SubPath[] =>
  subs.map((s) => ({ ...s, pts: s.pts.map(fn) }));

export function translatePath(d: string, dx: number, dy: number): string {
  return serializePath(mapPts(parsePath(d), (p) => ({ ...p, x: p.x + dx, y: p.y + dy })));
}

export function scalePath(d: string, sx: number, sy: number): string {
  return serializePath(
    mapPts(parsePath(d), (p) => ({ x: p.x * sx, y: p.y * sy, ix: p.ix * sx, iy: p.iy * sy, ox: p.ox * sx, oy: p.oy * sy })),
  );
}

function rotateSubs(subs: SubPath[], deg: number, cx: number, cy: number): SubPath[] {
  if (!deg) return subs;
  const r = (deg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const vec = (x: number, y: number): [number, number] => [x * cos - y * sin, x * sin + y * cos];
  return mapPts(subs, (p) => {
    const [x, y] = vec(p.x - cx, p.y - cy);
    const [ix, iy] = vec(p.ix, p.iy);
    const [ox, oy] = vec(p.ox, p.oy);
    return { x: x + cx, y: y + cy, ix, iy, ox, oy };
  });
}

function rectSubs(w: number, h: number, radius: DesignNode['radius']): SubPath[] {
  const [tl, tr, br, bl] = (Array.isArray(radius) ? radius : [radius, radius, radius, radius]).map((r) =>
    Math.max(0, Math.min(r, w / 2, h / 2)),
  );
  const k = 1 - KAPPA;
  const pts: PathPoint[] = [];
  const corner = (cornerX: number, cornerY: number, r: number, dirIn: [number, number], dirOut: [number, number]) => {
    // Corner with radius r: two anchors with handles pointing at the corner.
    if (r === 0) {
      pts.push(pt(cornerX, cornerY));
      return;
    }
    pts.push(pt(cornerX - dirIn[0] * r, cornerY - dirIn[1] * r, 0, 0, dirIn[0] * r * k, dirIn[1] * r * k));
    pts.push(pt(cornerX + dirOut[0] * r, cornerY + dirOut[1] * r, -dirOut[0] * r * k, -dirOut[1] * r * k));
  };
  corner(0, 0, tl, [0, -1], [1, 0]);
  corner(w, 0, tr, [1, 0], [0, 1]);
  corner(w, h, br, [0, 1], [-1, 0]);
  corner(0, h, bl, [-1, 0], [0, -1]);
  return [{ pts, closed: true }];
}

function ellipseSubs(w: number, h: number): SubPath[] {
  const rx = w / 2;
  const ry = h / 2;
  const hx = rx * KAPPA;
  const hy = ry * KAPPA;
  return [
    {
      closed: true,
      pts: [
        pt(rx, 0, -hx, 0, hx, 0),
        pt(w, ry, 0, -hy, 0, hy),
        pt(rx, h, hx, 0, -hx, 0),
        pt(0, ry, 0, hy, 0, -hy),
      ],
    },
  ];
}

/** Outline in the node's own box (0,0 = top-left), ignoring rotation. */
function localSubs(node: DesignNode): SubPath[] {
  if (node.type === 'rect') return rectSubs(node.w, node.h, node.radius);
  if (node.type === 'ellipse') return ellipseSubs(node.w, node.h);
  if (node.type === 'path') return parsePath(node.path?.d ?? '');
  if (node.type === 'bool') return parsePath(node.bool?.d ?? '');
  return [];
}

/** Outline in the parent's frame, with the node's rotation applied. */
function frameSubs(node: DesignNode): SubPath[] {
  const moved = mapPts(localSubs(node), (p) => ({ ...p, x: p.x + node.x, y: p.y + node.y }));
  return rotateSubs(moved, node.rotation, node.x + node.w / 2, node.y + node.h / 2);
}

/** Outline of a rectangle, ellipse, path or boolean in its parent's frame. */
export function shapeToPathData(node: DesignNode): string {
  return serializePath(frameSubs(node));
}

let scope: paper.PaperScope | null = null;
function ensureScope(): paper.PaperScope {
  if (!scope) {
    scope = new paper.PaperScope();
    scope.setup(new paper.Size(1, 1));
  }
  scope.activate();
  return scope;
}

function toPaperItem(subs: SubPath[], forceClosed: boolean): paper.PathItem {
  ensureScope();
  const paths = subs.map(
    (s) =>
      new paper.Path({
        segments: s.pts.map(
          (p) =>
            new paper.Segment(new paper.Point(p.x, p.y), new paper.Point(p.ix, p.iy), new paper.Point(p.ox, p.oy)),
        ),
        closed: s.closed || forceClosed,
        insert: false,
      }),
  );
  return paths.length === 1 ? paths[0] : new paper.CompoundPath({ children: paths, insert: false });
}

function fromPaperItem(item: paper.PathItem): SubPath[] {
  const paths = item instanceof paper.CompoundPath ? (item.children as paper.Path[]) : [item as paper.Path];
  return paths
    .filter((p) => p.segments.length > 1)
    .map((p) => ({
      closed: p.closed,
      pts: p.segments.map((s) =>
        pt(s.point.x, s.point.y, s.handleIn.x, s.handleIn.y, s.handleOut.x, s.handleOut.y),
      ),
    }));
}

function boundsOf(subs: SubPath[]): Rect | null {
  if (subs.length === 0) return null;
  const b = toPaperItem(subs, false).bounds;
  return { x: b.x, y: b.y, w: b.width, h: b.height };
}

/** Exact bounds of path data, or null when it has no geometry. */
export function pathBounds(d: string): Rect | null {
  return boundsOf(parsePath(d));
}

/** Moves path data so its bounds start at (0,0); returns the old origin and size. */
export function normalizePath(d: string): { d: string; bounds: Rect } | null {
  const b = pathBounds(d);
  if (!b) return null;
  return { d: translatePath(d, -b.x, -b.y), bounds: { x: b.x, y: b.y, w: Math.max(1, b.w), h: Math.max(1, b.h) } };
}

const cache = new WeakMap<DesignNode[], { op: BoolOp; value: { d: string; bounds: Rect } }>();

/**
 * Combines shapes (all in one parent frame). `d` is relative to the returned bounds.
 * Difference keeps the first child (bottom-most) and cuts the rest out of it, like Penpot.
 * An empty result (nothing in common) returns `d: ''` and the bounds of the children.
 */
export function computeBoolean(op: BoolOp, children: DesignNode[]): { d: string; bounds: Rect } {
  const hit = cache.get(children);
  if (hit && hit.op === op) return hit.value;
  const items = children.map((c) => toPaperItem(frameSubs(c), true));
  let result: paper.PathItem | null = items[0] ?? null;
  for (let i = 1; i < items.length && result; i += 1) {
    const rhs = items[i];
    const opts = { insert: false };
    result =
      op === 'union'
        ? result.unite(rhs, opts)
        : op === 'difference'
          ? result.subtract(rhs, opts)
          : op === 'intersection'
            ? result.intersect(rhs, opts)
            : result.exclude(rhs, opts);
  }
  const subs = result ? fromPaperItem(result) : [];
  const box = boundsOf(subs);
  let value: { d: string; bounds: Rect };
  if (!box) {
    const xs = children.map((c) => [c.x, c.y, c.x + c.w, c.y + c.h]);
    const x = Math.min(...xs.map((r) => r[0]));
    const y = Math.min(...xs.map((r) => r[1]));
    value = {
      d: '',
      bounds: {
        x,
        y,
        w: Math.max(1, Math.max(...xs.map((r) => r[2])) - x),
        h: Math.max(1, Math.max(...xs.map((r) => r[3])) - y),
      },
    };
  } else {
    value = {
      d: serializePath(mapPts(subs, (p) => ({ ...p, x: p.x - box.x, y: p.y - box.y }))),
      bounds: { x: box.x, y: box.y, w: Math.max(1, box.w), h: Math.max(1, box.h) },
    };
  }
  cache.set(children, { op, value });
  return value;
}

/** A plain path with the same outline; rotation is baked into the points. Null when empty. */
export function flattenNode(node: DesignNode): DesignNode | null {
  const subs = frameSubs(node);
  const norm = normalizePath(serializePath(subs));
  if (!norm) return null;
  const { children: _children, bool: _bool, ...rest } = node;
  return {
    ...rest,
    type: 'path',
    x: norm.bounds.x,
    y: norm.bounds.y,
    w: norm.bounds.w,
    h: norm.bounds.h,
    rotation: 0,
    radius: 0,
    path: {
      d: norm.d,
      closed: subs.every((s) => s.closed),
      fillRule: node.type === 'bool' ? 'evenodd' : 'nonzero',
    },
  };
}

/** Flat index of every anchor, across sub-paths. */
export function listPoints(d: string): PathPoint[] {
  return parsePath(d).flatMap((s) => s.pts);
}

/** Flat segment list: segment i joins the anchors at the returned flat indexes. */
export function listSegments(d: string): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let base = 0;
  for (const s of parsePath(d)) {
    const n = s.pts.length;
    const count = s.closed ? n : n - 1;
    for (let i = 0; i < count && n > 1; i += 1) out.push({ from: base + i, to: base + ((i + 1) % n) });
    base += n;
  }
  return out;
}

function locate(subs: SubPath[], flat: number): { s: number; i: number } | null {
  let base = 0;
  for (let s = 0; s < subs.length; s += 1) {
    if (flat < base + subs[s].pts.length) return { s, i: flat - base };
    base += subs[s].pts.length;
  }
  return null;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Splits the segment at `t` (0..1) with a new anchor that keeps the curve shape. */
export function insertPoint(d: string, segmentIndex: number, t: number): string {
  const subs = parsePath(d);
  const seg = listSegments(d)[segmentIndex];
  if (!seg) return d;
  const at = locate(subs, seg.from)!;
  const sub = subs[at.s];
  const a = sub.pts[at.i];
  const bIdx = (at.i + 1) % sub.pts.length;
  const b = sub.pts[bIdx];
  const p1 = { x: a.x + a.ox, y: a.y + a.oy };
  const p2 = { x: b.x + b.ix, y: b.y + b.iy };
  const q0 = { x: lerp(a.x, p1.x, t), y: lerp(a.y, p1.y, t) };
  const q1 = { x: lerp(p1.x, p2.x, t), y: lerp(p1.y, p2.y, t) };
  const q2 = { x: lerp(p2.x, b.x, t), y: lerp(p2.y, b.y, t) };
  const r0 = { x: lerp(q0.x, q1.x, t), y: lerp(q0.y, q1.y, t) };
  const r1 = { x: lerp(q1.x, q2.x, t), y: lerp(q1.y, q2.y, t) };
  const m = { x: lerp(r0.x, r1.x, t), y: lerp(r0.y, r1.y, t) };
  const straight = !hasHandle({ ...a, ix: 0, iy: 0 }) && !hasHandle({ ...b, ox: 0, oy: 0 });
  const fresh = straight
    ? pt(m.x, m.y)
    : pt(m.x, m.y, r0.x - m.x, r0.y - m.y, r1.x - m.x, r1.y - m.y);
  if (!straight) {
    a.ox = q0.x - a.x;
    a.oy = q0.y - a.y;
    b.ix = q2.x - b.x;
    b.iy = q2.y - b.y;
  }
  sub.pts.splice(at.i + 1, 0, fresh);
  return serializePath(subs);
}

/** Removes an anchor; a sub-path left with a single anchor disappears. */
export function removePoint(d: string, index: number): string {
  const subs = parsePath(d);
  const at = locate(subs, index);
  if (!at) return d;
  subs[at.s].pts.splice(at.i, 1);
  return serializePath(subs.filter((s) => s.pts.length > 1));
}

/** Corner (no handles) becomes a smooth curve point and the other way round. */
export function togglePointType(d: string, index: number): string {
  const subs = parsePath(d);
  const at = locate(subs, index);
  if (!at) return d;
  const sub = subs[at.s];
  const p = sub.pts[at.i];
  if (hasHandle(p)) {
    p.ix = p.iy = p.ox = p.oy = 0;
    return serializePath(subs);
  }
  const n = sub.pts.length;
  const prev = at.i > 0 ? sub.pts[at.i - 1] : sub.closed ? sub.pts[n - 1] : null;
  const next = at.i < n - 1 ? sub.pts[at.i + 1] : sub.closed ? sub.pts[0] : null;
  const from = prev ?? p;
  const to = next ?? p;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return d;
  const reach = Math.min(prev ? Math.hypot(p.x - prev.x, p.y - prev.y) : Infinity, next ? Math.hypot(next.x - p.x, next.y - p.y) : Infinity) / 3;
  p.ix = (-dx / len) * reach;
  p.iy = (-dy / len) * reach;
  p.ox = (dx / len) * reach;
  p.oy = (dy / len) * reach;
  return serializePath(subs);
}

/** Replaces one anchor (position and handles); used by the point and handle drags. */
export function setPoint(d: string, index: number, next: PathPoint): string {
  const subs = parsePath(d);
  const at = locate(subs, index);
  if (!at) return d;
  subs[at.s].pts[at.i] = next;
  return serializePath(subs);
}

/** Builds path data from pen points; null when fewer than two points. */
export function pointsToPath(points: PathPoint[], closed: boolean): string | null {
  return points.length < 2 ? null : serializePath([{ pts: points, closed }]);
}

export function isClosed(d: string): boolean {
  const subs = parsePath(d);
  return subs.length > 0 && subs.every((s) => s.closed);
}
