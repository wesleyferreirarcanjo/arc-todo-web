import type {
  DesignConstraints,
  DesignDoc,
  DesignLayout,
  DesignLayoutItem,
  DesignNode,
} from '../../types/design';
import { unionRect, type Rect } from './geometry';
import { applyConstraints, defaultFlex, defaultLayoutItem, type Size } from './layout';
import { newId } from './nodeDefaults';

export interface EditorState {
  doc: DesignDoc;
  selection: string[];
  past: DesignDoc[];
  future: DesignDoc[];
}

export type NodePatch = Partial<DesignNode> | ((node: DesignNode) => Partial<DesignNode>);

export type EditorAction =
  | { type: 'add'; node: DesignNode; parentId?: string | null; index?: number }
  | { type: 'update'; id: string; patch: NodePatch; amend?: boolean }
  | { type: 'updateMany'; ids: string[]; patch: NodePatch }
  | { type: 'move'; ids: string[]; dx: number; dy: number }
  | { type: 'resize'; id: string; rect: Rect; keepRatio?: boolean }
  | { type: 'rotate'; id: string; deg: number }
  | { type: 'delete'; ids: string[] }
  | { type: 'group'; ids: string[] }
  | { type: 'ungroup'; id: string }
  | { type: 'reorder'; id: string; parentId: string | null; index: number }
  | { type: 'duplicate'; ids: string[] }
  | { type: 'paste'; nodes: DesignNode[]; at: { x: number; y: number; parentId?: string | null } }
  | { type: 'duplicateBoardAtSize'; boardId: string; width: number }
  | { type: 'setLayout'; boardId: string; layout: DesignLayout | null }
  | { type: 'wrapInFlexLayout'; ids: string[] }
  | { type: 'setLayoutItem'; id: string; patch: Partial<DesignLayoutItem> }
  | { type: 'setConstraints'; id: string; constraints: DesignConstraints }
  /** `index` is the final position among the siblings. */
  | { type: 'reorderInLayout'; id: string; index: number }
  | { type: 'applyMeasuredBoxes'; boxes: Record<string, Partial<Rect>> }
  | { type: 'select'; ids: string[] }
  | { type: 'measure'; sizes: Record<string, { w: number; h: number }> }
  | { type: 'load'; doc: DesignDoc }
  | { type: 'undo' }
  | { type: 'redo' };

// ponytail: snapshot undo capped at 100 steps; upgrade to patch-based history if docs get large.
export const HISTORY_LIMIT = 100;
const BOARD_GAP = 80;
const DUPLICATE_OFFSET = 10;

export const emptyDoc = (): DesignDoc => ({ schema: 1, nodes: [] });

export function initialEditorState(doc: DesignDoc = emptyDoc()): EditorState {
  return { doc, selection: [], past: [], future: [] };
}

export interface NodeInfo {
  node: DesignNode;
  parentId: string | null;
  /** Absolute position of the nearest board ancestor (0,0 for the page). */
  origin: { x: number; y: number };
  /** Absolute rectangle on the page. */
  abs: Rect;
  /** Visible and no hidden ancestor. */
  shown: boolean;
}

/** Flat lookup of every node with its parent, origin and absolute rect. */
export function indexDoc(doc: DesignDoc): Map<string, NodeInfo> {
  const map = new Map<string, NodeInfo>();
  const walk = (
    nodes: DesignNode[],
    parentId: string | null,
    origin: { x: number; y: number },
    shown: boolean,
  ) => {
    for (const node of nodes) {
      const abs = { x: origin.x + node.x, y: origin.y + node.y, w: node.w, h: node.h };
      const nodeShown = shown && node.visible;
      map.set(node.id, { node, parentId, origin, abs, shown: nodeShown });
      if (node.children) {
        walk(
          node.children,
          node.id,
          node.type === 'board' ? { x: abs.x, y: abs.y } : origin,
          nodeShown,
        );
      }
    }
  };
  walk(doc.nodes, null, { x: 0, y: 0 }, true);
  return map;
}

const isContainer = (n: DesignNode) => n.type === 'board' || n.type === 'group';

function mapTree(
  nodes: DesignNode[],
  fn: (n: DesignNode) => DesignNode | null,
): DesignNode[] {
  let changed = false;
  const out: DesignNode[] = [];
  for (const n of nodes) {
    const kids = n.children ? mapTree(n.children, fn) : undefined;
    const withKids = kids !== n.children ? { ...n, children: kids } : n;
    const next = fn(withKids);
    if (next !== n) changed = true;
    if (next) out.push(next);
  }
  return changed ? out : nodes;
}

function updateNode(
  nodes: DesignNode[],
  id: string,
  fn: (n: DesignNode) => DesignNode,
): DesignNode[] {
  return mapTree(nodes, (n) => (n.id === id ? fn(n) : n));
}

function findNode(nodes: DesignNode[], id: string): DesignNode | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    const hit = n.children && findNode(n.children, id);
    if (hit) return hit;
  }
  return null;
}

function containsId(node: DesignNode, id: string): boolean {
  return node.id === id || (node.children?.some((c) => containsId(c, id)) ?? false);
}

function shift(node: DesignNode, dx: number, dy: number): DesignNode {
  const moved = { ...node, x: node.x + dx, y: node.y + dy };
  // Group children share the group's coordinate frame, so they move with it.
  return node.type === 'group' && node.children
    ? { ...moved, children: node.children.map((c) => shift(c, dx, dy)) }
    : moved;
}

/** Sets a node's rect; groups scale their children from the old bounds. */
function setRect(node: DesignNode, rect: Rect): DesignNode {
  if (node.type === 'board' && node.children && !node.layout) {
    const next = { ...node, x: rect.x, y: rect.y, w: rect.w, h: rect.h };
    return constrainChildren(next, { w: node.w, h: node.h }, { w: rect.w, h: rect.h });
  }
  if (node.type !== 'group' || !node.children) {
    return { ...node, x: rect.x, y: rect.y, w: rect.w, h: rect.h };
  }
  const sx = node.w > 0 ? rect.w / node.w : 1;
  const sy = node.h > 0 ? rect.h / node.h : 1;
  const children = node.children.map((c) =>
    setRect(c, {
      x: rect.x + (c.x - node.x) * sx,
      y: rect.y + (c.y - node.y) * sy,
      w: c.w * sx,
      h: c.h * sy,
    }),
  );
  return { ...node, x: rect.x, y: rect.y, w: rect.w, h: rect.h, children };
}

/** Children of a board without layout follow their constraints when it changes size. */
function constrainChildren(board: DesignNode, oldSize: Size, newSize: Size): DesignNode {
  if (board.type !== 'board' || board.layout || !board.children) return board;
  if (oldSize.w === newSize.w && oldSize.h === newSize.h) return board;
  const children = board.children.map((c) => {
    const r = applyConstraints(c, c.constraints, oldSize, newSize);
    return setRect(c, r);
  });
  return { ...board, children };
}

/** Hand-sizing an axis turns Fill or Hug into Fixed, like Penpot. */
function fixSizing(prev: DesignNode, next: DesignNode): DesignNode {
  const dw = next.w !== prev.w;
  const dh = next.h !== prev.h;
  if ((!dw && !dh) || (!next.layoutItem && !next.sizing)) return next;
  const out = { ...next };
  if (out.layoutItem) {
    out.layoutItem = {
      ...out.layoutItem,
      ...(dw ? { sizingH: 'fixed' as const } : {}),
      ...(dh ? { sizingV: 'fixed' as const } : {}),
    };
  }
  if (out.sizing) {
    out.sizing = { h: dw ? 'fixed' : out.sizing.h, v: dh ? 'fixed' : out.sizing.v };
  }
  return out;
}

function stripLayoutItem(n: DesignNode): DesignNode {
  if (!n.layoutItem) return n;
  const { layoutItem: _drop, ...rest } = n;
  return rest;
}

function applyPatch(node: DesignNode, patch: NodePatch): DesignNode {
  const p = typeof patch === 'function' ? patch(node) : patch;
  if (node.type === 'group') {
    const { x, y, w, h, ...rest } = p;
    const next = { ...node, ...rest };
    return setRect(next, {
      x: x ?? node.x,
      y: y ?? node.y,
      w: Math.max(1, w ?? node.w),
      h: Math.max(1, h ?? node.h),
    });
  }
  const next = { ...node, ...p };
  if (next.w === node.w && next.h === node.h) return next;
  const sized = fixSizing(node, next);
  return constrainChildren(sized, { w: node.w, h: node.h }, { w: sized.w, h: sized.h });
}

/** Recomputes group bounds bottom-up and drops groups left without children. */
function normalize(nodes: DesignNode[]): DesignNode[] {
  return mapTree(nodes, (n) => {
    if (n.type !== 'group') return n;
    const kids = n.children ?? [];
    if (kids.length === 0) return null;
    const box = unionRect(kids.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h })))!;
    if (box.x === n.x && box.y === n.y && box.w === n.w && box.h === n.h) return n;
    return { ...n, ...box };
  });
}

function insertInto(
  nodes: DesignNode[],
  parentId: string | null,
  items: DesignNode[],
  index?: number,
): DesignNode[] {
  const put = (list: DesignNode[]) => {
    const at = index === undefined ? list.length : Math.max(0, Math.min(index, list.length));
    return [...list.slice(0, at), ...items, ...list.slice(at)];
  };
  if (parentId === null) return put(nodes);
  return updateNode(nodes, parentId, (p) => ({ ...p, children: put(p.children ?? []) }));
}

function remove(nodes: DesignNode[], ids: Set<string>): DesignNode[] {
  return mapTree(nodes, (n) => (ids.has(n.id) ? null : n));
}

function freshIds(node: DesignNode): DesignNode {
  return {
    ...node,
    id: newId(),
    ...(node.children ? { children: node.children.map(freshIds) } : {}),
  };
}

/** Drops ids whose ancestor is also listed, so a move never applies twice. */
function topMost(doc: DesignDoc, ids: string[]): string[] {
  const idx = indexDoc(doc);
  const set = new Set(ids);
  return ids.filter((id) => {
    let p = idx.get(id)?.parentId ?? null;
    while (p) {
      if (set.has(p)) return false;
      p = idx.get(p)?.parentId ?? null;
    }
    return idx.has(id);
  });
}

function commit(state: EditorState, doc: DesignDoc, selection?: string[]): EditorState {
  if (doc === state.doc) {
    return selection ? { ...state, selection } : state;
  }
  return {
    doc,
    selection: selection ?? state.selection,
    past: [...state.past, state.doc].slice(-HISTORY_LIMIT),
    future: [],
  };
}

const withNodes = (doc: DesignDoc, nodes: DesignNode[]): DesignDoc =>
  nodes === doc.nodes ? doc : { ...doc, nodes };

function cleanSelection(doc: DesignDoc, selection: string[]): string[] {
  const idx = indexDoc(doc);
  return selection.filter((id) => idx.has(id));
}

function rightmostEdge(nodes: DesignNode[]): number {
  return nodes.reduce((m, n) => Math.max(m, n.x + n.w), 0);
}

function createBoard(box: Rect, children: DesignNode[], row: boolean): DesignNode {
  return {
    id: newId(),
    type: 'board',
    name: 'Flex layout',
    ...box,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fill: null,
    stroke: null,
    radius: 0,
    clip: false,
    layout: { ...defaultFlex(), direction: row ? 'row' : 'column' },
    children: children.map((c) => ({ ...c, x: c.x - box.x, y: c.y - box.y })),
  };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const { doc } = state;
  switch (action.type) {
    case 'select':
      return { ...state, selection: action.ids };

    case 'load':
      return initialEditorState(action.doc);

    case 'add': {
      const nodes = normalize(
        insertInto(doc.nodes, action.parentId ?? null, [action.node], action.index),
      );
      return commit(state, withNodes(doc, nodes), [action.node.id]);
    }

    case 'update': {
      const nodes = normalize(updateNode(doc.nodes, action.id, (n) => applyPatch(n, action.patch)));
      const next = withNodes(doc, nodes);
      if (action.amend) {
        return next === doc ? state : { ...state, doc: next };
      }
      return commit(state, next);
    }

    case 'updateMany': {
      const ids = new Set(action.ids);
      const nodes = normalize(mapTree(doc.nodes, (n) => (ids.has(n.id) ? applyPatch(n, action.patch) : n)));
      return commit(state, withNodes(doc, nodes));
    }

    case 'move': {
      if (action.dx === 0 && action.dy === 0) return state;
      const idx = indexDoc(doc);
      const ids = new Set(
        topMost(doc, action.ids).filter((id) => {
          // A locked node, or a node inside a locked ancestor, never moves.
          for (let cur: string | null = id; cur; cur = idx.get(cur)?.parentId ?? null) {
            if (idx.get(cur)?.node.locked) return false;
          }
          return true;
        }),
      );
      const nodes = normalize(
        mapTree(doc.nodes, (n) => (ids.has(n.id) ? shift(n, action.dx, action.dy) : n)),
      );
      return commit(state, withNodes(doc, nodes));
    }

    case 'resize': {
      const target = findNode(doc.nodes, action.id);
      if (!target || target.locked) return state;
      const ratio = target.w > 0 ? target.h / target.w : 1;
      const w = Math.max(1, action.rect.w);
      const h = action.keepRatio ? Math.max(1, w * ratio) : Math.max(1, action.rect.h);
      const nodes = normalize(
        updateNode(doc.nodes, action.id, (n) => {
          const resized = fixSizing(n, setRect(n, { x: action.rect.x, y: action.rect.y, w, h }));
          return resized.type === 'text' && resized.text
            ? { ...resized, text: { ...resized.text, autoSize: 'fixed' } }
            : resized;
        }),
      );
      return commit(state, withNodes(doc, nodes));
    }

    case 'rotate': {
      const deg = ((action.deg % 360) + 360) % 360;
      const nodes = updateNode(doc.nodes, action.id, (n) =>
        n.locked || n.type === 'group' ? n : { ...n, rotation: deg },
      );
      return commit(state, withNodes(doc, nodes));
    }

    case 'delete': {
      const nodes = normalize(remove(doc.nodes, new Set(action.ids)));
      const next = withNodes(doc, nodes);
      return commit(state, next, cleanSelection(next, state.selection));
    }

    case 'group': {
      const idx = indexDoc(doc);
      const first = idx.get(action.ids[0]);
      if (!first) return state;
      const parentId = first.parentId;
      const siblings = parentId ? (findNode(doc.nodes, parentId)?.children ?? []) : doc.nodes;
      const picked = siblings.filter((n) => action.ids.includes(n.id) && idx.get(n.id)?.parentId === parentId);
      if (picked.length === 0) return state;
      const at = siblings.indexOf(picked[0]);
      const box = unionRect(picked.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.h })))!;
      const group: DesignNode = {
        id: newId(),
        type: 'group',
        name: 'Group',
        ...box,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        fill: null,
        stroke: null,
        radius: 0,
        children: picked,
      };
      const without = remove(doc.nodes, new Set(picked.map((n) => n.id)));
      const nodes = insertInto(without, parentId, [group], at);
      return commit(state, withNodes(doc, nodes), [group.id]);
    }

    case 'ungroup': {
      const idx = indexDoc(doc);
      const info = idx.get(action.id);
      if (!info || info.node.type !== 'group') return state;
      const kids = info.node.children ?? [];
      const siblings = info.parentId ? (findNode(doc.nodes, info.parentId)?.children ?? []) : doc.nodes;
      const at = siblings.findIndex((n) => n.id === action.id);
      const without = remove(doc.nodes, new Set([action.id]));
      const nodes = insertInto(without, info.parentId, kids, at);
      return commit(state, withNodes(doc, nodes), kids.map((k) => k.id));
    }

    case 'reorder': {
      const idx = indexDoc(doc);
      const info = idx.get(action.id);
      if (!info) return state;
      const parent = action.parentId ? idx.get(action.parentId) : null;
      if (action.parentId && (!parent || !isContainer(parent.node))) return state;
      if (action.parentId && containsId(info.node, action.parentId)) return state;
      const newOrigin = parent
        ? parent.node.type === 'board'
          ? { x: parent.abs.x, y: parent.abs.y }
          : parent.origin
        : { x: 0, y: 0 };
      const dx = info.origin.x - newOrigin.x;
      const dy = info.origin.y - newOrigin.y;
      const moved = dx || dy ? shift(info.node, dx, dy) : info.node;
      const oldSiblings = info.parentId ? (findNode(doc.nodes, info.parentId)?.children ?? []) : doc.nodes;
      let index = action.index;
      // Removing from the same list first shifts later positions down by one.
      if (info.parentId === action.parentId && oldSiblings.findIndex((n) => n.id === action.id) < index) {
        index -= 1;
      }
      const nodes = normalize(insertInto(remove(doc.nodes, new Set([action.id])), action.parentId, [moved], index));
      return commit(state, withNodes(doc, nodes));
    }

    case 'duplicate': {
      const idx = indexDoc(doc);
      const ids = topMost(doc, action.ids);
      if (ids.length === 0) return state;
      let nodes = doc.nodes;
      const created: string[] = [];
      for (const id of ids) {
        const info = idx.get(id)!;
        const topBoard = info.node.type === 'board' && info.parentId === null;
        const copy = freshIds(info.node);
        const placed = topBoard
          ? { ...copy, name: `${copy.name} copy`, x: rightmostEdge(nodes) + BOARD_GAP, y: copy.y }
          : shift(copy, DUPLICATE_OFFSET, DUPLICATE_OFFSET);
        const siblings = info.parentId ? (findNode(nodes, info.parentId)?.children ?? []) : nodes;
        const at = siblings.findIndex((n) => n.id === id) + 1;
        nodes = insertInto(nodes, info.parentId, [placed], at);
        created.push(placed.id);
      }
      return commit(state, withNodes(doc, normalize(nodes)), created);
    }

    case 'paste': {
      if (action.nodes.length === 0) return state;
      const box = unionRect(action.nodes.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.h })))!;
      const dx = action.at.x - box.x;
      const dy = action.at.y - box.y;
      const copies = action.nodes.map((n) => shift(freshIds(n), dx, dy));
      const nodes = normalize(insertInto(doc.nodes, action.at.parentId ?? null, copies));
      return commit(state, withNodes(doc, nodes), copies.map((c) => c.id));
    }

    case 'duplicateBoardAtSize': {
      const board = doc.nodes.find((n) => n.id === action.boardId && n.type === 'board');
      if (!board) return state;
      const width = Math.max(1, Math.round(action.width));
      const copy = constrainChildren(
        {
          ...freshIds(board),
          name: `${board.name} · ${width}`,
          w: width,
          x: rightmostEdge(doc.nodes) + BOARD_GAP,
          y: board.y,
        },
        { w: board.w, h: board.h },
        { w: width, h: board.h },
      );
      return commit(state, withNodes(doc, [...doc.nodes, copy]), [copy.id]);
    }

    case 'setLayout': {
      const nodes = updateNode(doc.nodes, action.boardId, (n) => {
        if (n.type !== 'board') return n;
        const layout = action.layout;
        if (!layout) {
          // Children keep the x/y/w/h last measured from the layout, so nothing jumps.
          const { layout: _l, sizing: _s, ...rest } = n;
          return { ...rest, children: n.children?.map(stripLayoutItem) };
        }
        if (layout.type !== 'grid') return { ...n, layout };
        const cols = Math.max(1, layout.columns.length);
        let slot = 0;
        const children = n.children?.map((c) => {
          if (c.type === 'group' || c.layoutItem?.absolute || c.layoutItem?.grid) return c;
          const grid = { column: (slot % cols) + 1, row: Math.floor(slot / cols) + 1, columnSpan: 1, rowSpan: 1 };
          slot += 1;
          return { ...c, layoutItem: { ...defaultLayoutItem(), ...c.layoutItem, grid } };
        });
        return { ...n, layout, children };
      });
      return commit(state, withNodes(doc, nodes));
    }

    case 'wrapInFlexLayout': {
      const idx = indexDoc(doc);
      const first = idx.get(action.ids[0]);
      if (!first) return state;
      const parentId = first.parentId;
      const siblings = parentId ? (findNode(doc.nodes, parentId)?.children ?? []) : doc.nodes;
      const picked = siblings.filter((n) => action.ids.includes(n.id) && !n.locked);
      if (picked.length === 0) return state;
      const box = unionRect(picked.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.h })))!;
      const centers = picked.map((n) => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 }));
      const spread = (k: 'x' | 'y') => Math.max(...centers.map((c) => c[k])) - Math.min(...centers.map((c) => c[k]));
      const row = spread('x') >= spread('y');
      const ordered = [...picked].sort((a, b) => (row ? a.x - b.x : a.y - b.y));
      const board = createBoard(box, ordered, row);
      const at = siblings.indexOf(picked[0]);
      const without = remove(doc.nodes, new Set(picked.map((n) => n.id)));
      const nodes = normalize(insertInto(without, parentId, [board], at));
      return commit(state, withNodes(doc, nodes), [board.id]);
    }

    case 'setLayoutItem': {
      const nodes = updateNode(doc.nodes, action.id, (n) => {
        const merged = { ...defaultLayoutItem(), ...n.layoutItem, ...action.patch };
        const g = merged.grid;
        if (g) {
          const int = (v: number) => Math.max(1, Math.round(v) || 1);
          merged.grid = { column: int(g.column), row: int(g.row), columnSpan: int(g.columnSpan), rowSpan: int(g.rowSpan) };
        }
        return { ...n, layoutItem: merged };
      });
      return commit(state, withNodes(doc, nodes));
    }

    case 'setConstraints': {
      const nodes = updateNode(doc.nodes, action.id, (n) => ({ ...n, constraints: action.constraints }));
      return commit(state, withNodes(doc, nodes));
    }

    case 'reorderInLayout': {
      const info = indexDoc(doc).get(action.id);
      if (!info) return state;
      const siblings = info.parentId ? (findNode(doc.nodes, info.parentId)?.children ?? []) : doc.nodes;
      const at = siblings.findIndex((n) => n.id === action.id);
      const final = Math.max(0, Math.min(action.index, siblings.length - 1));
      if (at === final) return state;
      const nodes = insertInto(remove(doc.nodes, new Set([action.id])), info.parentId, [info.node], final);
      return commit(state, withNodes(doc, nodes));
    }

    case 'applyMeasuredBoxes': {
      const differs = (n: DesignNode, b: Partial<Rect>) =>
        (['x', 'y', 'w', 'h'] as const).some((k) => b[k] !== undefined && Math.abs(n[k] - b[k]!) > 0.5);
      const changed = Object.entries(action.boxes).some(([id, b]) => {
        const n = findNode(doc.nodes, id);
        return n && differs(n, b);
      });
      if (!changed) return state;
      const nodes = normalize(
        mapTree(doc.nodes, (n) => {
          const b = action.boxes[n.id];
          return b && differs(n, b) ? { ...n, ...b } : n;
        }),
      );
      // Measured boxes are derived from the layout, so they fold into the edit that caused them.
      return { ...state, doc: withNodes(doc, nodes) };
    }

    case 'measure': {
      const changed = Object.entries(action.sizes).some(([id, s]) => {
        const n = findNode(doc.nodes, id);
        return n && (Math.abs(n.w - s.w) > 0.5 || Math.abs(n.h - s.h) > 0.5);
      });
      if (!changed) return state;
      const nodes = normalize(
        mapTree(doc.nodes, (n) => {
          const s = action.sizes[n.id];
          return s && n.type === 'text' && (Math.abs(n.w - s.w) > 0.5 || Math.abs(n.h - s.h) > 0.5)
            ? { ...n, w: s.w, h: s.h }
            : n;
        }),
      );
      // Measured sizes are derived layout, not an edit: no history entry.
      return { ...state, doc: withNodes(doc, nodes) };
    }

    case 'undo': {
      if (state.past.length === 0) return state;
      const prev = state.past[state.past.length - 1];
      return {
        doc: prev,
        selection: cleanSelection(prev, state.selection),
        past: state.past.slice(0, -1),
        future: [doc, ...state.future],
      };
    }

    case 'redo': {
      if (state.future.length === 0) return state;
      const [next, ...rest] = state.future;
      return {
        doc: next,
        selection: cleanSelection(next, state.selection),
        past: [...state.past, doc].slice(-HISTORY_LIMIT),
        future: rest,
      };
    }
  }
}
