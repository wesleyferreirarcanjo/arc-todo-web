import type { CSSProperties } from 'react';
import type { Guide, Handle, Rect } from '../../lib/design/geometry';

const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

const HANDLE_LABEL: Record<Handle, string> = {
  nw: 'top left',
  n: 'top',
  ne: 'top right',
  e: 'right',
  se: 'bottom right',
  s: 'bottom',
  sw: 'bottom left',
  w: 'left',
};

interface SelectionOverlayProps {
  rect: Rect;
  rotation: number;
  /** Resize and rotate handles show for one unlocked node only. */
  interactive: boolean;
}

export function SelectionOverlay({ rect, rotation, interactive }: SelectionOverlayProps) {
  const style: CSSProperties = {
    left: rect.x,
    top: rect.y,
    width: rect.w,
    height: rect.h,
    transform: rotation ? `rotate(${rotation}deg)` : undefined,
  };
  return (
    <div className="design-selection" style={style} aria-hidden="true">
      {interactive && (
        <>
          {HANDLES.map((h) => (
            <span
              key={h}
              className={`design-handle design-handle-${h}`}
              data-handle={h}
              title={`Resize from ${HANDLE_LABEL[h]}`}
            />
          ))}
          <span className="design-handle design-handle-rotate" data-handle="rotate" title="Rotate" />
        </>
      )}
    </div>
  );
}

export function GuideLines({ guides }: { guides: Guide[] }) {
  return (
    <>
      {guides.map((g, i) => (
        <span
          key={i}
          className={`design-guide design-guide-${g.axis}`}
          style={
            g.axis === 'x'
              ? { left: g.pos, top: g.from, height: g.to - g.from }
              : { top: g.pos, left: g.from, width: g.to - g.from }
          }
        />
      ))}
    </>
  );
}

/** Track cells of the grid board in focus. */
export function GridCells({
  cols,
  rows,
}: {
  cols: { x: number; w: number }[];
  rows: { y: number; h: number }[];
}) {
  return (
    <>
      {rows.flatMap((r, ri) =>
        cols.map((c, ci) => (
          <span
            key={`${ri}-${ci}`}
            className="design-grid-cell"
            style={{ left: c.x, top: r.y, width: c.w, height: r.h }}
          />
        )),
      )}
    </>
  );
}

/** Insertion line or target cell while dragging inside a layout. */
export function DropLine({ rect }: { rect: Rect }) {
  return <span className="design-drop-line" style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }} />;
}
