import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { EditorAction } from '../../lib/design/editorReducer';
import {
  insertPoint,
  listPoints,
  listSegments,
  removePoint,
  setPoint,
  togglePointType,
  type PathPoint,
} from '../../lib/design/pathOps';
import type { DesignNode } from '../../types/design';

interface Vec {
  x: number;
  y: number;
}

interface PathEditOverlayProps {
  node: DesignNode;
  /** Page position of the node's box (top-left). */
  abs: Vec;
  zoom: number;
  toWorld: (clientX: number, clientY: number) => Vec;
  onDraft: (action: EditorAction | null) => void;
  onCommit: (action: EditorAction) => void;
  onExit: () => void;
}

type Grab = { kind: 'point' | 'in' | 'out'; index: number; baseD: string; base: Vec; orig: PathPoint; moved: boolean; lastD: string };

const SEGMENT_SAMPLES = 40;

function bezier(a: PathPoint, b: PathPoint, t: number): Vec {
  const p1 = { x: a.x + a.ox, y: a.y + a.oy };
  const p2 = { x: b.x + b.ix, y: b.y + b.iy };
  const u = 1 - t;
  return {
    x: u * u * u * a.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * b.x,
    y: u * u * u * a.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * b.y,
  };
}

function segmentPath(a: PathPoint, b: PathPoint): string {
  return `M${a.x} ${a.y} C${a.x + a.ox} ${a.y + a.oy} ${b.x + b.ix} ${b.y + b.iy} ${b.x} ${b.y}`;
}

/** Point editing for one path: drag points and handles, click a segment to add a point. */
export function PathEditOverlay({ node, abs, zoom, toWorld, onDraft, onCommit, onExit }: PathEditOverlayProps) {
  const d = node.path?.d ?? '';
  const [selected, setSelected] = useState<number | null>(null);
  const grab = useRef<Grab | null>(null);
  /** Points hit by the last two presses; null when the press was on a segment or a handle. */
  const presses = useRef<[number | null, number | null]>([null, null]);
  const live = useRef({ d, selected, id: node.id, onCommit, onExit });
  live.current = { d, selected, id: node.id, onCommit, onExit };

  const pts = listPoints(d);
  const segments = listSegments(d);
  const px = 1 / zoom;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const cur = live.current;
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        cur.onExit();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && cur.selected !== null) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const next = removePoint(cur.d, cur.selected);
        if (next === '') {
          cur.onCommit({ type: 'delete', ids: [cur.id] });
          cur.onExit();
        } else {
          cur.onCommit({ type: 'updatePath', id: cur.id, d: next });
          setSelected(null);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  function begin(e: ReactPointerEvent<SVGElement>, kind: Grab['kind'], index: number, baseD: string, onPoint = false) {
    e.stopPropagation();
    e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);
    setSelected(index);
    presses.current = [presses.current[1], onPoint ? index : null];
    grab.current = { kind, index, baseD, base: { ...abs }, orig: listPoints(baseD)[index], moved: false, lastD: baseD };
  }

  function onSegmentDown(e: ReactPointerEvent<SVGPathElement>, segIndex: number) {
    const seg = segments[segIndex];
    const local = toWorld(e.clientX, e.clientY);
    const lx = local.x - abs.x;
    const ly = local.y - abs.y;
    let bestT = 0.5;
    let best = Infinity;
    for (let i = 1; i < SEGMENT_SAMPLES; i += 1) {
      const t = i / SEGMENT_SAMPLES;
      const p = bezier(pts[seg.from], pts[seg.to], t);
      const dist = Math.hypot(p.x - lx, p.y - ly);
      if (dist < best) {
        best = dist;
        bestT = t;
      }
    }
    const next = insertPoint(d, segIndex, bestT);
    onCommit({ type: 'updatePath', id: node.id, d: next });
    begin(e, 'point', seg.from + 1, next);
  }

  function onMove(e: ReactPointerEvent<SVGSVGElement>) {
    const g = grab.current;
    if (!g) return;
    const w = toWorld(e.clientX, e.clientY);
    const lx = w.x - g.base.x;
    const ly = w.y - g.base.y;
    const o = g.orig;
    let next: PathPoint;
    if (g.kind === 'point') {
      next = { ...o, x: lx, y: ly };
    } else {
      const hx = lx - o.x;
      const hy = ly - o.y;
      const isOut = g.kind === 'out';
      next = isOut ? { ...o, ox: hx, oy: hy } : { ...o, ix: hx, iy: hy };
      const otherX = isOut ? o.ix : o.ox;
      const otherY = isOut ? o.iy : o.oy;
      const own = isOut ? [o.ox, o.oy] : [o.ix, o.iy];
      const cross = own[0] * otherY - own[1] * otherX;
      const dot = own[0] * otherX + own[1] * otherY;
      const len = Math.hypot(hx, hy);
      const otherLen = Math.hypot(otherX, otherY);
      // Smooth points keep their opposite handle in line; Alt breaks it.
      if (!e.altKey && len > 0 && otherLen > 0 && dot < 0 && Math.abs(cross) < 0.01 * otherLen * Math.hypot(own[0], own[1])) {
        const mx = (-hx / len) * otherLen;
        const my = (-hy / len) * otherLen;
        if (isOut) Object.assign(next, { ix: mx, iy: my });
        else Object.assign(next, { ox: mx, oy: my });
      }
    }
    g.moved = true;
    g.lastD = setPoint(g.baseD, g.index, next);
    onDraft({ type: 'updatePath', id: node.id, d: g.lastD });
  }

  function onUp(e: ReactPointerEvent<SVGSVGElement>) {
    const g = grab.current;
    grab.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (!g) return;
    onDraft(null);
    if (g.moved) onCommit({ type: 'updatePath', id: node.id, d: g.lastD });
  }

  // Pointer capture sends the double-click to the svg, not to the point that was pressed.
  function onDoubleClick(e: ReactMouseEvent<SVGSVGElement>) {
    e.stopPropagation();
    const [first, second] = presses.current;
    if (second !== null && first === second) onCommit({ type: 'updatePath', id: node.id, d: togglePointType(d, second) });
  }

  const neighbours = new Set<number>();
  if (selected !== null) {
    neighbours.add(selected);
    for (const s of segments) {
      if (s.from === selected) neighbours.add(s.to);
      if (s.to === selected) neighbours.add(s.from);
    }
  }

  return (
    <svg className="design-path-edit" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDoubleClick}>
      <g transform={`translate(${abs.x} ${abs.y})`}>
        <path d={d} className="design-path-edit-outline" strokeWidth={1.5 * px} />
        {segments.map((s, i) => (
          <path
            key={`s${i}`}
            d={segmentPath(pts[s.from], pts[s.to])}
            className="design-path-edit-segment"
            strokeWidth={10 * px}
            onPointerDown={(e) => onSegmentDown(e, i)}
          />
        ))}
        {[...neighbours].map((i) => {
          const p = pts[i];
          if (!p) return null;
          return (
            <g key={`h${i}`} className="design-path-edit-handle" strokeWidth={px}>
              {(['in', 'out'] as const).map((k) => {
                const hx = p.x + (k === 'in' ? p.ix : p.ox);
                const hy = p.y + (k === 'in' ? p.iy : p.oy);
                if (hx === p.x && hy === p.y) return null;
                return (
                  <g key={k}>
                    <line x1={p.x} y1={p.y} x2={hx} y2={hy} />
                    <circle cx={hx} cy={hy} r={4 * px} onPointerDown={(e) => begin(e, k, i, d)} />
                  </g>
                );
              })}
            </g>
          );
        })}
        {pts.map((p, i) => (
          <rect
            key={`p${i}`}
            className={`design-path-edit-point${selected === i ? ' is-selected' : ''}`}
            x={p.x - 4.5 * px}
            y={p.y - 4.5 * px}
            width={9 * px}
            height={9 * px}
            strokeWidth={1.5 * px}
            onPointerDown={(e) => begin(e, 'point', i, d, true)}
          />
        ))}
      </g>
    </svg>
  );
}
