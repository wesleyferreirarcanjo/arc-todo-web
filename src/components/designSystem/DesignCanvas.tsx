import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MutableRefObject,
  type PointerEvent,
} from 'react';
import type {
  DesignBoard,
  DesignBoardSummary,
  DesignSystem,
} from '../../types/designSystem';
import { BoardFrame } from './BoardFrame';

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 2;
const ZOOM_STEP = 1.25;
const PAN_STEP = 80;
const DRAG_THRESHOLD = 4;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

interface DesignCanvasProps {
  design: DesignSystem;
  components: DesignBoardSummary[];
  pages: DesignBoardSummary[];
  /** Full boards (with html) by id; pages arrive lazily. */
  loaded: Record<string, DesignBoard>;
  componentBoards: DesignBoard[];
  openCounts: Record<string, number>;
  onNeedBoard: (boardId: string) => void;
  onOpen: (slug: string, width: number) => void;
}

interface FrameCellProps {
  design: DesignSystem;
  summary: DesignBoardSummary;
  board: DesignBoard | undefined;
  componentBoards: DesignBoard[];
  width: number;
  openCount: number;
  onNeedBoard: (boardId: string) => void;
  onOpen: (slug: string, width: number) => void;
  dragMoved: MutableRefObject<boolean>;
}

function FrameCell({
  design,
  summary,
  board,
  componentBoards,
  width,
  openCount,
  onNeedBoard,
  onOpen,
  dragMoved,
}: FrameCellProps) {
  const cellRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (board) return;
    const node = cellRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      onNeedBoard(summary.id);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onNeedBoard(summary.id);
          observer.disconnect();
        }
      },
      { rootMargin: '400px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [board, onNeedBoard, summary.id]);

  return (
    <div className="ds-cell" style={{ width }} ref={cellRef}>
      <p className="ds-cell-caption">
        <span className="ds-cell-width">{width}px</span>
        {openCount > 0 && (
          <span className="ds-count-badge">
            {openCount} open {openCount === 1 ? 'comment' : 'comments'}
          </span>
        )}
      </p>
      <div className="ds-cell-stage" style={{ width }}>
        {board ? (
          <BoardFrame
            design={design}
            board={board}
            components={componentBoards}
            width={width}
            prototype={false}
            title={`${summary.name} at ${width}px`}
          />
        ) : (
          <p className="ds-cell-loading status-message">Loading board...</p>
        )}
        <button
          type="button"
          className="ds-cell-open"
          data-board-open={`${summary.slug}:${width}`}
          aria-label={`Open ${summary.name} at ${width}px`}
          onClick={() => {
            if (dragMoved.current) return;
            onOpen(summary.slug, width);
          }}
        />
      </div>
    </div>
  );
}

export function DesignCanvas({
  design,
  components,
  pages,
  loaded,
  componentBoards,
  openCounts,
  onNeedBoard,
  onOpen,
}: DesignCanvasProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0.3);
  const [pan, setPan] = useState({ x: 16, y: 16 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(
    null,
  );
  const dragMoved = useRef(false);
  const fitted = useRef(false);

  const fit = useCallback(() => {
    const viewport = viewportRef.current;
    const world = worldRef.current;
    if (!viewport || !world || world.offsetWidth === 0) return;
    setZoom(clampZoom((viewport.clientWidth - 32) / world.offsetWidth));
    setPan({ x: 16, y: 16 });
  }, []);

  useLayoutEffect(() => {
    if (fitted.current) return;
    fitted.current = true;
    fit();
  }, [fit]);

  const zoomBy = useCallback((factor: number) => {
    setZoom((current) => clampZoom(current * factor));
  }, []);

  // Wheel needs a non-passive listener to stop the browser page zoom.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    function onWheel(event: WheelEvent) {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        zoomBy(event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP);
      } else {
        setPan((p) => ({ x: p.x - event.deltaX, y: p.y - event.deltaY }));
      }
    }
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [zoomBy]);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, px: pan.x, py: pan.y };
    dragMoved.current = false;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) + Math.abs(dy) > DRAG_THRESHOLD) dragMoved.current = true;
    if (dragMoved.current) setPan({ x: start.px + dx, y: start.py + dy });
  }

  function onPointerEnd(event: PointerEvent<HTMLDivElement>) {
    drag.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    // The click that follows a drag fires after this; clear on the next tick.
    window.setTimeout(() => {
      dragMoved.current = false;
    }, 0);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    switch (event.key) {
      case 'ArrowLeft':
        setPan((p) => ({ ...p, x: p.x + PAN_STEP }));
        break;
      case 'ArrowRight':
        setPan((p) => ({ ...p, x: p.x - PAN_STEP }));
        break;
      case 'ArrowUp':
        setPan((p) => ({ ...p, y: p.y + PAN_STEP }));
        break;
      case 'ArrowDown':
        setPan((p) => ({ ...p, y: p.y - PAN_STEP }));
        break;
      case '+':
      case '=':
        zoomBy(ZOOM_STEP);
        break;
      case '-':
        zoomBy(1 / ZOOM_STEP);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  const sections = useMemo(
    () => [
      { id: 'components', label: 'Components', boards: components },
      { id: 'pages', label: 'Pages', boards: pages },
    ],
    [components, pages],
  );

  return (
    <div className="ds-canvas-wrap">
      <div className="ds-zoom-controls" role="group" aria-label="Zoom">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          aria-label="Zoom out"
          disabled={zoom <= MIN_ZOOM}
          onClick={() => zoomBy(1 / ZOOM_STEP)}
        >
          -
        </button>
        <span className="ds-zoom-value" aria-live="polite">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          aria-label="Zoom in"
          disabled={zoom >= MAX_ZOOM}
          onClick={() => zoomBy(ZOOM_STEP)}
        >
          +
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={fit}>
          Fit width
        </button>
      </div>
      <div
        ref={viewportRef}
        className="ds-canvas"
        role="region"
        aria-label="Design system canvas. Arrow keys pan, plus and minus zoom."
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onKeyDown={onKeyDown}
      >
        <div
          ref={worldRef}
          className="ds-world"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          {sections.map((section) => (
            <section key={section.id} className="ds-section">
              <h2 className="ds-section-title">{section.label}</h2>
              {section.boards.length === 0 && (
                <p className="status-message">
                  {section.id === 'components'
                    ? 'No components yet.'
                    : 'No pages match this filter.'}
                </p>
              )}
              {section.boards.map((summary) => (
                <div key={summary.id} className="ds-row">
                  <h3 className="ds-row-title">
                    <span>{summary.name}</span>
                    {summary.status && (
                      <span
                        className={`task-badge ds-status-badge ds-status-${summary.status}`}
                      >
                        {summary.status === 'live' ? 'Live' : 'Planned'}
                      </span>
                    )}
                    {summary.task_id && (
                      <span className="ds-task-link">
                        Task {summary.task_display_id ?? summary.task_id}
                      </span>
                    )}
                  </h3>
                  <div className="ds-row-frames">
                    {design.breakpoints.map((width) => (
                      <FrameCell
                        key={width}
                        design={design}
                        summary={summary}
                        board={loaded[summary.id]}
                        componentBoards={componentBoards}
                        width={width}
                        openCount={openCounts[`${summary.id}:${width}`] ?? 0}
                        onNeedBoard={onNeedBoard}
                        onOpen={onOpen}
                        dragMoved={dragMoved}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
