import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { serializePath, type PathPoint } from '../../lib/design/pathOps';

interface Vec {
  x: number;
  y: number;
}

interface PenToolProps {
  view: { x: number; y: number; zoom: number };
  toWorld: (clientX: number, clientY: number) => Vec;
  /** Anchors of existing paths (page coordinates) the pen snaps to. */
  snapTargets: Vec[];
  /** Space-pan is active; the pen ignores the pointer. */
  suspended: boolean;
  onCommit: (points: PathPoint[], closed: boolean) => void;
}

const SNAP_PX = 8;
const CLOSE_PX = 8;
const DRAG_SLOP_PX = 3;

/**
 * Pen: click adds a corner point, click-drag adds a curve point, click the first point
 * closes, Enter or Escape finishes an open path. Shift locks to 45 degrees.
 */
export function PenTool({ view, toWorld, snapTargets, suspended, onCommit }: PenToolProps) {
  const [points, setPoints] = useState<PathPoint[]>([]);
  const [cursor, setCursor] = useState<Vec | null>(null);
  const drag = useRef<number | null>(null);
  const pointsRef = useRef(points);
  pointsRef.current = points;
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  function resolve(e: { clientX: number; clientY: number; shiftKey: boolean }): Vec {
    let p = toWorld(e.clientX, e.clientY);
    const last = pointsRef.current[pointsRef.current.length - 1];
    if (e.shiftKey && last) {
      const angle = Math.round(Math.atan2(p.y - last.y, p.x - last.x) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(p.x - last.x, p.y - last.y);
      p = { x: last.x + Math.cos(angle) * len, y: last.y + Math.sin(angle) * len };
    }
    const near = snapTargets.find((t) => Math.hypot(t.x - p.x, t.y - p.y) * view.zoom <= SNAP_PX);
    return near ?? p;
  }

  function finish(closed: boolean) {
    const list = pointsRef.current;
    setPoints([]);
    drag.current = null;
    if (list.length >= 2) commitRef.current(list, closed);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const list = pointsRef.current;
      if (list.length === 0) return;
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        finish(false);
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setPoints(list.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // finish only reads refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || suspended) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = resolve(e);
    const first = points[0];
    if (first && points.length >= 2 && Math.hypot(first.x - p.x, first.y - p.y) * view.zoom <= CLOSE_PX) {
      finish(true);
      return;
    }
    setPoints([...points, { x: p.x, y: p.y, ix: 0, iy: 0, ox: 0, oy: 0 }]);
    drag.current = points.length;
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const p = resolve(e);
    setCursor(p);
    const idx = drag.current;
    if (idx === null) return;
    const anchor = pointsRef.current[idx];
    if (!anchor) return;
    const ox = p.x - anchor.x;
    const oy = p.y - anchor.y;
    if (Math.hypot(ox, oy) * view.zoom < DRAG_SLOP_PX) return;
    setPoints(pointsRef.current.map((q, i) => (i === idx ? { ...q, ox, oy, ix: -ox, iy: -oy } : q)));
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  }

  const px = 1 / view.zoom;
  const ghost =
    points.length > 0 && cursor
      ? serializePath([{ pts: [...points, { x: cursor.x, y: cursor.y, ix: 0, iy: 0, ox: 0, oy: 0 }], closed: false }])
      : '';
  const closing =
    cursor && points.length >= 2 && Math.hypot(points[0].x - cursor.x, points[0].y - cursor.y) * view.zoom <= CLOSE_PX;
  const last = points[points.length - 1];

  return (
    <div
      className="design-pen-layer"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={() => setCursor(null)}
    >
      <svg className="design-pen-svg" aria-hidden="true">
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          {ghost && <path d={ghost} className="design-pen-path" strokeWidth={1.5 * px} />}
          {last && (last.ox !== 0 || last.oy !== 0) && (
            <g className="design-pen-handle" strokeWidth={px}>
              <line x1={last.x + last.ix} y1={last.y + last.iy} x2={last.x + last.ox} y2={last.y + last.oy} />
              <circle cx={last.x + last.ix} cy={last.y + last.iy} r={3 * px} />
              <circle cx={last.x + last.ox} cy={last.y + last.oy} r={3 * px} />
            </g>
          )}
          {points.map((p, i) => (
            <rect
              key={i}
              className={`design-pen-point${i === 0 && closing ? ' is-closing' : ''}`}
              x={p.x - 4 * px}
              y={p.y - 4 * px}
              width={8 * px}
              height={8 * px}
              strokeWidth={1.5 * px}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}
