import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  editorReducer,
  indexDoc,
  type EditorAction,
  type EditorState,
  type NodeInfo,
} from '../../lib/design/editorReducer';
import {
  pointInRect,
  rectContains,
  resizeRect,
  snap,
  unionRect,
  type Guide,
  type Handle,
  type Rect,
} from '../../lib/design/geometry';
import { isInFlow } from '../../lib/design/layout';
import { resolveDoc, type ComponentMap, type LiveMains } from '../../lib/design/components';
import { createNode, DEFAULT_BOARD } from '../../lib/design/nodeDefaults';
import { listPoints, type PathPoint } from '../../lib/design/pathOps';
import type { DesignNode } from '../../types/design';
import { DesignViewContext } from './NodeView';
import { NodeView } from './NodeView';
import { PathEditOverlay } from './PathEditOverlay';
import { PenTool } from './PenTool';
import { DropLine, GridCells, GuideLines, SelectionOverlay } from './SelectionOverlay';

export type DesignTool = 'select' | 'board' | 'rect' | 'ellipse' | 'text' | 'pen';

export interface CanvasHandle {
  fit: () => void;
  /** Fits a page-space box in the viewport with the same padding as `fit`. */
  /** Animates by default; `animate: false`, reduced motion or a zoom change over 4x jump in one step. */
  fitBox: (box: { x: number; y: number; w: number; h: number }, opts?: { animate?: boolean }) => void;
  zoomTo100: () => void;
  zoomBy: (factor: number) => void;
  /** Stops an in-flight drag or draw. Returns true when one was active. */
  cancelGesture: () => boolean;
  /** Enters point editing for the selected path. Returns true when it did. */
  editSelectedPath: () => boolean;
  /** Centers the view on a page point. */
  centerOn: (x: number, y: number) => void;
  /** Where to drop a new element so it lands in view. */
  getPlacement: () => { parentId: string | null; x: number; y: number; parentSize: { w: number; h: number } | null };
}

interface CanvasProps {
  editor: EditorState;
  dispatch: Dispatch<EditorAction>;
  tool: DesignTool;
  onToolChange: (tool: DesignTool) => void;
  readOnly: boolean;
  /** Text is measured only once the design's fonts are in. */
  fontsReady?: boolean;
  orgId: string;
  projectId: string;
  editingId: string | null;
  onEditText: (id: string, isNew: boolean) => void;
  onTextCommit: (id: string, content: string) => void;
  /** Changing this value re-fits the view (page switch). */
  fitKey: string;
  onZoomChange: (zoom: number) => void;
  /** Components known to the design; copies are resolved from them for display. */
  components: ComponentMap;
  liveMains: LiveMains;
  /** A component dragged from Assets was dropped; `parent` is the board under the drop. */
  onDropComponent?: (componentId: string, at: { x: number; y: number }, parentId: string | null) => void;
  /** Comments mode: a click drops a pin instead of selecting or drawing. */
  commentsMode?: boolean;
  onCommentPoint?: (point: { boardId: string | null; x: number; y: number }) => void;
  /** Read-only canvas: a click without a drag picks this layer (null for empty canvas). */
  onPick?: (id: string | null) => void;
  /** Drawn inside the page space, e.g. comment pins. */
  overlay?: ReactNode;
}

export const COMPONENT_DRAG_TYPE = 'application/x-arc-design-component';

type Gesture =
  | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number; pick?: string | null }
  | {
      kind: 'move';
      start: { x: number; y: number };
      ids: string[];
      base: Rect;
      candidates: Rect[];
      moved: boolean;
      /** Set when the dragged node is an in-flow child of this layout board. */
      flowParent?: string;
      drop?: FlowDrop | null;
      /** Alt-drag: leave the layout and move freely by this delta. */
      free?: { dx: number; dy: number };
    }
  | { kind: 'resize'; id: string; handle: Handle; start: { x: number; y: number }; rect: Rect }
  | { kind: 'rotate'; id: string; center: { x: number; y: number } }
  | { kind: 'marquee'; start: { x: number; y: number }; additive: boolean; boardId: string | null }
  | { kind: 'draw'; tool: Exclude<DesignTool, 'select' | 'pen'>; start: { x: number; y: number } };

type FlowDrop =
  | { kind: 'order'; index: number; mark: Rect }
  | { kind: 'cell'; column: number; row: number; mark: Rect };

interface GridGeo {
  boardId: string;
  cols: { x: number; w: number }[];
  rows: { y: number; h: number }[];
}

const nearestSpan = (spans: { a: number; b: number }[], pos: number): number => {
  let best = 0;
  let bestD = Infinity;
  spans.forEach((s, i) => {
    const d = pos < s.a ? s.a - pos : pos > s.b ? pos - s.b : 0;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
};

interface View {
  x: number;
  y: number;
  zoom: number;
}

const MIN_ZOOM = 0.02;
const MAX_ZOOM = 64;
const SNAP_PX = 4;
const DRAG_SLOP_PX = 3;
const FIT_PADDING = 64;
/** A fly to a board skips the animation past this zoom ratio; the travel would blur past. */
const FLY_MAX_SCALE = 4;

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

function rectFrom(a: { x: number; y: number }, b: { x: number; y: number }): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

/** Outermost group that has not been entered; else the node itself. */
function resolveSelectable(index: Map<string, NodeInfo>, hitId: string, entered: Set<string>): string {
  const chain: string[] = [];
  for (let cur: string | null = hitId; cur; cur = index.get(cur)?.parentId ?? null) chain.push(cur);
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    const n = index.get(chain[i])?.node;
    if ((n?.type === 'group' || n?.view?.instanceOf) && !entered.has(chain[i])) return chain[i];
  }
  return hitId;
}

function deepestBoardAt(index: Map<string, NodeInfo>, p: { x: number; y: number }): NodeInfo | null {
  let best: NodeInfo | null = null;
  for (const info of index.values()) {
    if (info.node.type !== 'board' || !info.shown || info.node.locked || info.node.view) continue;
    if (!pointInRect(p.x, p.y, info.abs)) continue;
    if (!best || info.abs.w * info.abs.h <= best.abs.w * best.abs.h) best = info;
  }
  return best;
}

export const Canvas = forwardRef<CanvasHandle, CanvasProps>(function Canvas(
  {
    editor,
    dispatch,
    tool,
    onToolChange,
    readOnly,
    fontsReady = true,
    orgId,
    projectId,
    editingId,
    onEditText,
    onTextCommit,
    fitKey,
    onZoomChange,
    components,
    liveMains,
    onDropComponent,
    commentsMode = false,
    onCommentPoint,
    onPick,
    overlay,
  },
  ref,
) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [spaceDown, setSpaceDown] = useState(false);
  const [draft, setDraft] = useState<EditorAction | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [drawing, setDrawing] = useState<{ tool: DesignTool; rect: Rect } | null>(null);
  const [panning, setPanning] = useState(false);
  const [dropMark, setDropMark] = useState<Rect | null>(null);
  const [gridGeo, setGridGeo] = useState<GridGeo | null>(null);
  const [entered, setEntered] = useState<Set<string>>(() => new Set());
  const [editPathId, setEditPathId] = useState<string | null>(null);
  const gesture = useRef<Gesture | null>(null);

  const baseIndex = useMemo(
    () => indexDoc(resolveDoc(editor.doc, components, liveMains)),
    [editor.doc, components, liveMains],
  );
  const displayDoc = useMemo(
    () => resolveDoc(draft ? editorReducer(editor, draft).doc : editor.doc, components, liveMains),
    [draft, editor, components, liveMains],
  );
  const displayIndex = useMemo(() => indexDoc(displayDoc), [displayDoc]);

  const fly = useRef(0);
  const stopFly = useCallback(() => {
    cancelAnimationFrame(fly.current);
    fly.current = 0;
  }, []);
  const setViewNow = useCallback(
    (next: View) => {
      viewRef.current = next;
      setView(next);
      onZoomChange(next.zoom);
    },
    [onZoomChange],
  );
  // Any direct view change (wheel, zoom keys, pan) wins over a running fly.
  const applyView = useCallback(
    (next: View) => {
      stopFly();
      setViewNow(next);
    },
    [stopFly, setViewNow],
  );

  const toWorld = useCallback((clientX: number, clientY: number) => {
    const r = wrapRef.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (clientX - r.left - v.x) / v.zoom, y: (clientY - r.top - v.y) / v.zoom };
  }, []);

  const zoomAt = useCallback(
    (factor: number, cx: number, cy: number) => {
      const v = viewRef.current;
      const zoom = clampZoom(v.zoom * factor);
      const k = zoom / v.zoom;
      applyView({ zoom, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k });
    },
    [applyView],
  );

  /**
   * Pans and zooms so the box fits the viewport with FIT_PADDING around it; no box resets to 100%.
   * Animates over --duration-overlay with an ease-out cubic, retargeting from the current view.
   */
  const fitBox = useCallback((box: { x: number; y: number; w: number; h: number } | null, opts?: { animate?: boolean }) => {
    const el = wrapRef.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    if (!box || width === 0) {
      applyView({ x: width / 2, y: height / 2, zoom: 1 });
      return;
    }
    const zoom = clampZoom(
      Math.min(2, (width - FIT_PADDING * 2) / Math.max(1, box.w), (height - FIT_PADDING * 2) / Math.max(1, box.h)),
    );
    const to = { zoom, x: width / 2 - (box.x + box.w / 2) * zoom, y: height / 2 - (box.y + box.h / 2) * zoom };
    const from = viewRef.current;
    const ms = parseFloat(getComputedStyle(el).getPropertyValue('--duration-overlay')) * 1000;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (opts?.animate === false || reduce || !(ms > 0) || Math.max(zoom / from.zoom, from.zoom / zoom) > FLY_MAX_SCALE) {
      applyView(to);
      return;
    }
    stopFly();
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const e = 1 - (1 - t) ** 3;
      const mix = (a: number, b: number) => a + (b - a) * e;
      setViewNow({ zoom: mix(from.zoom, to.zoom), x: mix(from.x, to.x), y: mix(from.y, to.y) });
      fly.current = t < 1 ? requestAnimationFrame(tick) : 0;
    };
    fly.current = requestAnimationFrame(tick);
  }, [applyView, stopFly, setViewNow]);

  const fit = useCallback((opts?: { animate?: boolean }) => {
    fitBox(unionRect(editor.doc.nodes.filter((n) => n.visible).map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.h }))), opts);
  }, [fitBox, editor.doc.nodes]);

  // Pointer or key input stops a running fly at once (capture runs before handlers that start a new one).
  useEffect(() => {
    const el = wrapRef.current;
    el?.addEventListener('pointerdown', stopFly, true);
    window.addEventListener('keydown', stopFly, true);
    return () => {
      el?.removeEventListener('pointerdown', stopFly, true);
      window.removeEventListener('keydown', stopFly, true);
      stopFly();
    };
  }, [stopFly]);

  const cancelGesture = useCallback(() => {
    const active = gesture.current !== null;
    gesture.current = null;
    setDraft(null);
    setGuides([]);
    setMarquee(null);
    setDrawing(null);
    setDropMark(null);
    setPanning(false);
    return active;
  }, []);

  const editSelectedPath = useCallback(() => {
    if (readOnly || editor.selection.length !== 1) return false;
    const node = baseIndex.get(editor.selection[0])?.node;
    if (!node || node.type !== 'path' || node.locked) return false;
    setEditPathId(node.id);
    return true;
  }, [readOnly, editor.selection, baseIndex]);

  // Point editing ends when the path is deselected, deleted, or another tool is picked.
  useEffect(() => {
    if (editPathId && (tool !== 'select' || editor.selection.length !== 1 || editor.selection[0] !== editPathId || !baseIndex.has(editPathId))) {
      setEditPathId(null);
    }
  }, [editPathId, tool, editor.selection, baseIndex]);

  const penTargets = useMemo(() => {
    if (tool !== 'pen') return [];
    const out: { x: number; y: number }[] = [];
    for (const info of baseIndex.values()) {
      if (info.node.type !== 'path' || !info.shown || !info.node.path) continue;
      for (const p of listPoints(info.node.path.d)) out.push({ x: info.abs.x + p.x, y: info.abs.y + p.y });
    }
    return out;
  }, [tool, baseIndex]);

  function commitPen(points: PathPoint[], closed: boolean) {
    const parent = deepestBoardAt(baseIndex, points[0]);
    const origin = parent ? parent.abs : { x: 0, y: 0 };
    dispatch({
      type: 'createPath',
      points: points.map((p) => ({ ...p, x: p.x - origin.x, y: p.y - origin.y })),
      closed,
      parentId: parent?.node.id ?? null,
    });
    onToolChange('select');
  }

  useImperativeHandle(
    ref,
    () => ({
      editSelectedPath,
      fit: () => fit(),
      fitBox,
      zoomTo100: () => {
        const r = wrapRef.current!.getBoundingClientRect();
        zoomAt(1 / viewRef.current.zoom, r.width / 2, r.height / 2);
      },
      zoomBy: (factor) => {
        const r = wrapRef.current!.getBoundingClientRect();
        zoomAt(factor, r.width / 2, r.height / 2);
      },
      cancelGesture,
      centerOn: (x, y) => {
        const r = wrapRef.current!.getBoundingClientRect();
        const zoom = viewRef.current.zoom;
        applyView({ zoom, x: r.width / 2 - x * zoom, y: r.height / 2 - y * zoom });
      },
      getPlacement: () => {
        const r = wrapRef.current!.getBoundingClientRect();
        const c = toWorld(r.left + r.width / 2, r.top + r.height / 2);
        const board = deepestBoardAt(baseIndex, c);
        if (!board) return { parentId: null, x: c.x, y: c.y, parentSize: null };
        return {
          parentId: board.node.id,
          x: c.x - board.abs.x,
          y: c.y - board.abs.y,
          parentSize: { w: board.abs.w, h: board.abs.h },
        };
      },
    }),
    [fit, fitBox, zoomAt, cancelGesture, toWorld, applyView, baseIndex, editSelectedPath],
  );

  // Fit when the page changes (and once the viewport has a size).
  useLayoutEffect(() => {
    fit({ animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  // Measure auto-sized text after layout and fonts load.
  useLayoutEffect(() => {
    if (readOnly || !fontsReady) return;
    const measure = () => {
      const sizes: Record<string, { w: number; h: number }> = {};
      wrapRef.current?.querySelectorAll<HTMLElement>('[data-autosize]').forEach((el) => {
        const id = el.dataset.nodeId;
        if (id) sizes[id] = { w: el.offsetWidth, h: el.offsetHeight };
      });
      if (Object.keys(sizes).length > 0) dispatch({ type: 'measure', sizes });
    };
    measure();
    void document.fonts?.ready.then(measure);
  }, [editor.doc, dispatch, readOnly, fontsReady]);

  // Layout boards place their in-flow children with CSS; store the real boxes back in the tree.
  // ponytail: offset* values are whole pixels; use getBoundingClientRect / zoom for sub-pixel fidelity.
  useLayoutEffect(() => {
    if (readOnly || !fontsReady) return;
    const run = () => {
      const boxes: Record<string, Partial<Rect>> = {};
      wrapRef.current?.querySelectorAll<HTMLElement>('[data-measure]').forEach((el) => {
        const id = el.dataset.nodeId;
        if (!id) return;
        const size = { w: el.offsetWidth, h: el.offsetHeight };
        boxes[id] = el.dataset.measure === 'flow' ? { x: el.offsetLeft, y: el.offsetTop, ...size } : size;
      });
      if (Object.keys(boxes).length > 0) dispatch({ type: 'applyMeasuredBoxes', boxes });
    };
    run();
    void document.fonts?.ready.then(run);
  }, [editor.doc, dispatch, readOnly, fontsReady]);

  // Track geometry of the grid board in focus, for the cell overlay and cell drops.
  const gridBoardId = useMemo(() => {
    const info = editor.selection.length === 1 ? baseIndex.get(editor.selection[0]) : undefined;
    if (!info) return null;
    if (info.node.layout?.type === 'grid') return info.node.id;
    const parent = info.parentId ? baseIndex.get(info.parentId) : undefined;
    return parent?.node.layout?.type === 'grid' ? parent.node.id : null;
  }, [editor.selection, baseIndex]);

  useLayoutEffect(() => {
    const info = gridBoardId ? baseIndex.get(gridBoardId) : undefined;
    const body = gridBoardId
      ? wrapRef.current?.querySelector<HTMLElement>(`[data-node-id="${gridBoardId}"] > .design-board-body`)
      : null;
    if (!info || !body || readOnly) {
      setGridGeo(null);
      return;
    }
    const cs = getComputedStyle(body);
    const sizes = (v: string) => v.split(' ').map(parseFloat).filter((n) => Number.isFinite(n));
    const build = (tracks: number[], start: number, gap: number) => {
      let pos = start;
      return tracks.map((t) => {
        const span = { a: pos, w: t };
        pos += t + gap;
        return span;
      });
    };
    const cols = build(sizes(cs.gridTemplateColumns), info.abs.x + (parseFloat(cs.paddingLeft) || 0), parseFloat(cs.columnGap) || 0);
    const rows = build(sizes(cs.gridTemplateRows), info.abs.y + (parseFloat(cs.paddingTop) || 0), parseFloat(cs.rowGap) || 0);
    const next: GridGeo = {
      boardId: info.node.id,
      cols: cols.map((c) => ({ x: c.a, w: c.w })),
      rows: rows.map((r) => ({ y: r.a, h: r.w })),
    };
    setGridGeo((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, [gridBoardId, baseIndex, readOnly]);

  // Wheel: Ctrl/Cmd zooms at the cursor, plain wheel pans. Needs a non-passive listener.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        zoomAt(Math.exp(-e.deltaY * 0.0025), e.clientX - r.left, e.clientY - r.top);
      } else {
        const v = viewRef.current;
        applyView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt, applyView]);

  // Space held pans with the pointer, like Penpot.
  useEffect(() => {
    const typing = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !typing(e.target)) {
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        setSpaceDown(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  function snapCandidates(ids: string[]): Rect[] {
    const first = baseIndex.get(ids[0]);
    if (!first) return [];
    const parent = first.parentId ? baseIndex.get(first.parentId) : null;
    const out: Rect[] = [];
    for (const info of baseIndex.values()) {
      if (!info.shown || ids.includes(info.node.id) || info.parentId !== first.parentId) continue;
      out.push(info.abs);
    }
    if (parent && parent.node.type === 'board') out.push(parent.abs);
    return out;
  }

  function flowDropTarget(parentId: string, id: string, p: { x: number; y: number }): FlowDrop | null {
    const parent = baseIndex.get(parentId);
    const layout = parent?.node.layout;
    if (!parent || !layout) return null;
    const zoom = viewRef.current.zoom;
    if (layout.type === 'grid') {
      if (!gridGeo || gridGeo.boardId !== parentId || gridGeo.cols.length === 0 || gridGeo.rows.length === 0) return null;
      const ci = nearestSpan(gridGeo.cols.map((c) => ({ a: c.x, b: c.x + c.w })), p.x);
      const ri = nearestSpan(gridGeo.rows.map((r) => ({ a: r.y, b: r.y + r.h })), p.y);
      return {
        kind: 'cell',
        column: ci + 1,
        row: ri + 1,
        mark: { x: gridGeo.cols[ci].x, y: gridGeo.rows[ri].y, w: gridGeo.cols[ci].w, h: gridGeo.rows[ri].h },
      };
    }
    const rest = (parent.node.children ?? []).filter((c) => c.id !== id);
    const flowing = rest.filter((c) => isInFlow(c, layout));
    if (flowing.length === 0) return null;
    const main = layout.direction.startsWith('row') ? 'x' : 'y';
    const reverse = layout.direction.endsWith('reverse');
    const dist = (r: Rect) => Math.hypot(r.x + r.w / 2 - p.x, r.y + r.h / 2 - p.y);
    let near = flowing[0];
    for (const c of flowing) {
      if (dist(baseIndex.get(c.id)!.abs) < dist(baseIndex.get(near.id)!.abs)) near = c;
    }
    const r = baseIndex.get(near.id)!.abs;
    const center = main === 'x' ? r.x + r.w / 2 : r.y + r.h / 2;
    const visualBefore = (main === 'x' ? p.x : p.y) < center;
    const before = visualBefore !== reverse;
    const t = 2 / zoom;
    const edge = main === 'x' ? (visualBefore ? r.x : r.x + r.w) : visualBefore ? r.y : r.y + r.h;
    const mark = main === 'x' ? { x: edge - t / 2, y: r.y, w: t, h: r.h } : { x: r.x, y: edge - t / 2, w: r.w, h: t };
    return { kind: 'order', index: rest.indexOf(near) + (before ? 0 : 1), mark };
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    wrapRef.current?.focus({ preventScroll: true });
    const target = e.target as HTMLElement;
    const startPan = () => {
      const v = viewRef.current;
      gesture.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: v.x, vy: v.y };
      setPanning(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    };
    if (e.button === 1 || spaceDown || readOnly) {
      if (e.button === 0 || e.button === 1) startPan();
      if (readOnly && onPick && e.button === 0 && !spaceDown && gesture.current?.kind === 'pan') {
        const hit = target.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
        gesture.current.pick = hit && baseIndex.has(hit) ? resolveSelectable(baseIndex, hit, entered) : null;
      }
      return;
    }
    if (e.button !== 0) return;
    if (tool === 'pen') return; // the pen layer owns the pointer
    const world = toWorld(e.clientX, e.clientY);
    if (commentsMode) {
      const board = deepestBoardAt(baseIndex, world);
      onCommentPoint?.({
        boardId: board?.node.id ?? null,
        x: world.x - (board?.abs.x ?? 0),
        y: world.y - (board?.abs.y ?? 0),
      });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);

    const handleEl = target.closest<HTMLElement>('[data-handle]');
    if (handleEl && editor.selection.length === 1) {
      const id = editor.selection[0];
      const info = baseIndex.get(id);
      if (!info) return;
      if (handleEl.dataset.handle === 'rotate') {
        gesture.current = {
          kind: 'rotate',
          id,
          center: { x: info.abs.x + info.abs.w / 2, y: info.abs.y + info.abs.h / 2 },
        };
      } else {
        gesture.current = {
          kind: 'resize',
          id,
          handle: handleEl.dataset.handle as Handle,
          start: world,
          rect: { x: info.node.x, y: info.node.y, w: info.node.w, h: info.node.h },
        };
      }
      return;
    }

    if (tool !== 'select') {
      gesture.current = { kind: 'draw', tool, start: world };
      setDrawing({ tool, rect: { ...world, w: 0, h: 0 } });
      return;
    }

    const hitEl = target.closest<HTMLElement>('[data-node-id]');
    let hitId = hitEl?.dataset.nodeId ?? null;
    if (editPathId) {
      if (hitId === editPathId) return; // points are edited, the path itself stays put
    } else if (editor.selection.length === 1) {
      // A boolean's sources are not drawn, so a selected one is grabbed by its outline box.
      const sel = baseIndex.get(editor.selection[0]);
      if (sel && sel.parentId && baseIndex.get(sel.parentId)?.node.type === 'bool' && pointInRect(world.x, world.y, sel.abs)) {
        hitId = sel.node.id;
      }
    }
    if (hitId && baseIndex.get(hitId)?.node.type === 'board' && !baseIndex.get(hitId)?.node.view && !target.closest('[data-board-label]')) {
      hitId = null; // empty board area starts a marquee, like Penpot
    }

    if (!hitId) {
      const board = deepestBoardAt(baseIndex, world);
      if (!e.shiftKey) dispatch({ type: 'select', ids: [] });
      setEntered(new Set());
      gesture.current = { kind: 'marquee', start: world, additive: e.shiftKey, boardId: board?.node.id ?? null };
      return;
    }

    const id = resolveSelectable(baseIndex, hitId, entered);
    if (e.shiftKey) {
      const set = new Set(editor.selection);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      dispatch({ type: 'select', ids: [...set] });
      return;
    }
    const ids = editor.selection.includes(id) ? editor.selection : [id];
    if (!editor.selection.includes(id)) dispatch({ type: 'select', ids: [id] });
    if (ids.some((i) => baseIndex.get(i)?.node.view?.inner)) return;
    const base = unionRect(ids.map((i) => baseIndex.get(i)?.abs).filter((r): r is Rect => Boolean(r)));
    if (!base) return;
    const only = ids.length === 1 ? baseIndex.get(ids[0]) : undefined;
    const holder = only?.parentId ? baseIndex.get(only.parentId) : undefined;
    const flowParent =
      only && holder?.node.layout && isInFlow(only.node, holder.node.layout) ? holder.node.id : undefined;
    gesture.current = { kind: 'move', start: world, ids, base, candidates: snapCandidates(ids), moved: false, flowParent };
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g) return;
    const zoom = viewRef.current.zoom;
    if (g.kind === 'pan') {
      applyView({ ...viewRef.current, x: g.vx + e.clientX - g.sx, y: g.vy + e.clientY - g.sy });
      return;
    }
    const w = toWorld(e.clientX, e.clientY);
    switch (g.kind) {
      case 'move': {
        let dx = w.x - g.start.x;
        let dy = w.y - g.start.y;
        if (!g.moved && Math.hypot(dx, dy) * zoom < DRAG_SLOP_PX) return;
        g.moved = true;
        if (g.flowParent) {
          // In a layout the drop spot decides the order; Alt leaves the layout instead.
          g.free = e.altKey ? { dx, dy } : undefined;
          g.drop = e.altKey ? null : flowDropTarget(g.flowParent, g.ids[0], w);
          setDropMark(g.drop?.mark ?? null);
          break;
        }
        if (e.altKey) {
          setGuides([]);
        } else {
          const s = snap({ ...g.base, x: g.base.x + dx, y: g.base.y + dy }, g.candidates, SNAP_PX, zoom);
          dx += s.dx;
          dy += s.dy;
          setGuides(s.guides);
        }
        setDraft({ type: 'move', ids: g.ids, dx, dy });
        break;
      }
      case 'resize': {
        const rect = resizeRect(g.rect, g.handle, w.x - g.start.x, w.y - g.start.y, e.shiftKey);
        setDraft({ type: 'resize', id: g.id, rect, keepRatio: e.shiftKey });
        break;
      }
      case 'rotate': {
        let deg = (Math.atan2(w.y - g.center.y, w.x - g.center.x) * 180) / Math.PI + 90;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        setDraft({ type: 'rotate', id: g.id, deg });
        break;
      }
      case 'marquee':
        setMarquee(rectFrom(g.start, w));
        break;
      case 'draw':
        setDrawing({ tool: g.tool, rect: rectFrom(g.start, w) });
        break;
    }
  }

  function finishDraw(g: Extract<Gesture, { kind: 'draw' }>, rect: Rect) {
    const zoom = viewRef.current.zoom;
    const dragged = rect.w * zoom >= 4 && rect.h * zoom >= 4;
    const parent = g.tool === 'board' ? null : deepestBoardAt(baseIndex, g.start);
    const origin = parent ? { x: parent.abs.x, y: parent.abs.y } : { x: 0, y: 0 };
    const local = { x: rect.x - origin.x, y: rect.y - origin.y };
    let node: DesignNode;
    if (g.tool === 'board') {
      node = createNode('board', {
        x: rect.x,
        y: rect.y,
        ...(dragged ? { w: rect.w, h: rect.h } : { w: DEFAULT_BOARD.w, h: DEFAULT_BOARD.h }),
      });
    } else if (g.tool === 'text') {
      node = createNode('text', {
        x: local.x,
        y: local.y,
        ...(dragged ? { w: rect.w, text: { ...createNode('text').text!, autoSize: 'height' } } : {}),
      });
    } else {
      node = createNode(g.tool, { x: local.x, y: local.y, ...(dragged ? { w: rect.w, h: rect.h } : {}) });
    }
    dispatch({ type: 'add', node, parentId: parent?.node.id ?? null });
    onToolChange('select');
    if (g.tool === 'text') onEditText(node.id, true);
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    gesture.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setPanning(false);
    if (!g) return;
    if (g.kind === 'pan' && g.pick !== undefined && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < DRAG_SLOP_PX) {
      onPick?.(g.pick);
    }
    const w = toWorld(e.clientX, e.clientY);
    if (g.kind === 'move' || g.kind === 'resize' || g.kind === 'rotate') {
      if (g.kind === 'move' && g.flowParent) {
        if (g.free) {
          dispatch({ type: 'setLayoutItem', id: g.ids[0], patch: { absolute: true } });
          dispatch({ type: 'move', ids: g.ids, dx: g.free.dx, dy: g.free.dy });
        } else if (g.drop?.kind === 'order') {
          dispatch({ type: 'reorderInLayout', id: g.ids[0], index: g.drop.index });
        } else if (g.drop?.kind === 'cell') {
          const cur = baseIndex.get(g.ids[0])?.node.layoutItem?.grid;
          dispatch({
            type: 'setLayoutItem',
            id: g.ids[0],
            patch: { grid: { columnSpan: 1, rowSpan: 1, ...cur, column: g.drop.column, row: g.drop.row } },
          });
        }
      } else if (draft) {
        dispatch(draft);
      }
    } else if (g.kind === 'marquee') {
      const box = rectFrom(g.start, w);
      if (box.w * viewRef.current.zoom >= 3 || box.h * viewRef.current.zoom >= 3) {
        const pool = [...baseIndex.values()].filter(
          (i) => i.shown && !i.node.locked && i.parentId === g.boardId,
        );
        const picked = pool.filter((i) => rectContains(box, i.abs)).map((i) => i.node.id);
        dispatch({ type: 'select', ids: g.additive ? [...new Set([...editor.selection, ...picked])] : picked });
      }
    } else if (g.kind === 'draw') {
      finishDraw(g, rectFrom(g.start, w));
    }
    setDraft(null);
    setGuides([]);
    setMarquee(null);
    setDrawing(null);
    setDropMark(null);
  }

  function onDoubleClick(e: ReactPointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) {
    if (readOnly || commentsMode || tool !== 'select') return;
    // Pointer capture makes the canvas the event target, and the first click may put a resize
    // handle over a small layer, so look for the topmost layer under the pointer.
    const hitId = document
      .elementsFromPoint(e.clientX, e.clientY)
      .map((el) => el.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId)
      .find(Boolean);
    const info = hitId ? baseIndex.get(hitId) : undefined;
    if (!hitId || !info) return;
    if (info.node.type === 'text') {
      onEditText(hitId, false);
      return;
    }
    if (info.node.type === 'path' && !info.node.locked) {
      dispatch({ type: 'select', ids: [hitId] });
      setEditPathId(hitId);
      return;
    }
    if (info.node.type === 'bool') {
      // Double-click goes into the boolean: pick the topmost source under the pointer.
      const w = toWorld(e.clientX, e.clientY);
      const kids = [...(info.node.children ?? [])].reverse();
      const hit =
        kids.find((k) => {
          const a = baseIndex.get(k.id)?.abs;
          return a && pointInRect(w.x, w.y, a);
        }) ?? kids[0];
      if (hit) dispatch({ type: 'select', ids: [hit.id] });
      return;
    }
    const selectable = resolveSelectable(baseIndex, hitId, entered);
    if (selectable !== hitId) {
      setEntered((prev) => new Set(prev).add(selectable));
      dispatch({ type: 'select', ids: [hitId] });
    }
  }

  const selected = editor.selection
    .map((id) => displayIndex.get(id))
    .filter((i): i is NodeInfo => Boolean(i));
  const box = unionRect(selected.map((i) => i.abs));
  const single = selected.length === 1 ? selected[0] : null;
  const interactive = Boolean(
    single && !single.node.locked && !readOnly && single.shown && !single.node.view?.inner && !editPathId,
  );
  const editing = editPathId ? displayIndex.get(editPathId) : undefined;

  const cursorClass = panning || spaceDown || readOnly ? 'is-pan' : tool !== 'select' || commentsMode ? 'is-draw' : '';

  return (
    <div
      ref={wrapRef}
      className={`design-canvas ${cursorClass}`}
      tabIndex={0}
      role="application"
      aria-label="Design canvas"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={cancelGesture}
      onDoubleClick={onDoubleClick}
      onDragOver={(e) => {
        if (!readOnly && e.dataTransfer.types.includes(COMPONENT_DRAG_TYPE)) e.preventDefault();
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(COMPONENT_DRAG_TYPE);
        if (!id || readOnly) return;
        e.preventDefault();
        const world = toWorld(e.clientX, e.clientY);
        const board = deepestBoardAt(baseIndex, world);
        onDropComponent?.(
          id,
          board ? { x: world.x - board.abs.x, y: world.y - board.abs.y } : world,
          board?.node.id ?? null,
        );
      }}
    >
      <div
        className="design-world"
        style={
          {
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
            '--design-zoom': view.zoom,
          } as React.CSSProperties
        }
      >
        {/* The shell loads four static weights. Imported designs also use intermediate weights. */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@300..900&display=swap" />
        <DesignViewContext.Provider value={{ orgId, projectId, editingId, onTextCommit }}>
          {displayDoc.nodes.map((n) => (
            <NodeView key={n.id} node={n} />
          ))}
        </DesignViewContext.Provider>
        {editing && editing.node.type === 'path' && !readOnly && (
          <PathEditOverlay
            node={editing.node}
            abs={{ x: editing.abs.x, y: editing.abs.y }}
            zoom={view.zoom}
            toWorld={toWorld}
            onDraft={setDraft}
            onCommit={dispatch}
            onExit={() => setEditPathId(null)}
          />
        )}
        {box && !readOnly && (
          <SelectionOverlay rect={box} rotation={single?.node.rotation ?? 0} interactive={interactive} />
        )}
        {gridGeo && !readOnly && <GridCells cols={gridGeo.cols} rows={gridGeo.rows} />}
        {dropMark && <DropLine rect={dropMark} />}
        <GuideLines guides={guides} />
        {overlay}
        {marquee && (
          <div
            className="design-marquee"
            style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
          />
        )}
        {drawing && (
          <div
            className="design-marquee design-draw-ghost"
            style={{ left: drawing.rect.x, top: drawing.rect.y, width: drawing.rect.w, height: drawing.rect.h }}
          />
        )}
      </div>
      {tool === 'pen' && !readOnly && (
        <PenTool view={view} toWorld={toWorld} snapTargets={penTargets} suspended={spaceDown} onCommit={commitPen} />
      )}
    </div>
  );
});
