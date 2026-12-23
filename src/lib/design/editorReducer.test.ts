import { describe, expect, it } from 'vitest';
import type { DesignDoc, DesignNode } from '../../types/design';
import { editorReducer, initialEditorState, type EditorState } from './editorReducer';
import { defaultFlex } from './layout';
import { createNode } from './nodeDefaults';

const rect = (id: string, x: number, y: number, w = 50, h = 50): DesignNode =>
  createNode('rect', { id, name: id, x, y, w, h });

function seed(): { state: EditorState; board: DesignNode } {
  const board = createNode('board', {
    id: 'b1',
    name: 'Home',
    x: 0,
    y: 0,
    w: 1440,
    h: 900,
    children: [rect('a', 10, 10), rect('b', 100, 40, 30, 30)],
  });
  const doc: DesignDoc = { schema: 1, nodes: [board] };
  return { state: initialEditorState(doc), board };
}

const byId = (nodes: DesignNode[], id: string): DesignNode | undefined => {
  for (const n of nodes) {
    if (n.id === id) return n;
    const hit = n.children && byId(n.children, id);
    if (hit) return hit;
  }
  return undefined;
};

describe('editorReducer', () => {
  it('adds a rect inside a board, selects it and records history', () => {
    const { state } = seed();
    const r = rect('c', 5, 5);
    const next = editorReducer(state, { type: 'add', node: r, parentId: 'b1' });
    expect(next.doc.nodes[0].children?.map((n) => n.id)).toEqual(['a', 'b', 'c']);
    expect(next.selection).toEqual(['c']);
    expect(next.past.length).toBe(1);
  });

  it('moves a node and refuses to move a locked one', () => {
    const { state } = seed();
    const moved = editorReducer(state, { type: 'move', ids: ['a'], dx: 3, dy: 0 });
    expect(byId(moved.doc.nodes, 'a')?.x).toBe(13);
    const locked = editorReducer(moved, { type: 'update', id: 'a', patch: { locked: true } });
    const still = editorReducer(locked, { type: 'move', ids: ['a'], dx: 3, dy: 0 });
    expect(byId(still.doc.nodes, 'a')?.x).toBe(13);
  });

  it('groups at the lower index with union bounds, and ungroups back', () => {
    const { state } = seed();
    const grouped = editorReducer(state, { type: 'group', ids: ['b', 'a'] });
    const kids = grouped.doc.nodes[0].children!;
    expect(kids.length).toBe(1);
    const g = kids[0];
    expect(g.type).toBe('group');
    expect(g.children?.map((n) => n.id)).toEqual(['a', 'b']);
    expect({ x: g.x, y: g.y, w: g.w, h: g.h }).toEqual({ x: 10, y: 10, w: 120, h: 60 });
    const ungrouped = editorReducer(grouped, { type: 'ungroup', id: g.id });
    expect(ungrouped.doc.nodes[0].children?.map((n) => n.id)).toEqual(['a', 'b']);
  });

  it('moving a group moves its children and recomputes bounds', () => {
    const { state } = seed();
    const grouped = editorReducer(state, { type: 'group', ids: ['a', 'b'] });
    const gid = grouped.doc.nodes[0].children![0].id;
    const moved = editorReducer(grouped, { type: 'move', ids: [gid], dx: 5, dy: 7 });
    expect(byId(moved.doc.nodes, 'a')?.x).toBe(15);
    expect(byId(moved.doc.nodes, gid)?.y).toBe(17);
  });

  it('delete then undo restores the doc; redo deletes again; new action clears future', () => {
    const { state } = seed();
    const deleted = editorReducer(state, { type: 'delete', ids: ['a'] });
    expect(byId(deleted.doc.nodes, 'a')).toBeUndefined();
    const undone = editorReducer(deleted, { type: 'undo' });
    expect(undone.doc).toEqual(state.doc);
    const redone = editorReducer(undone, { type: 'redo' });
    expect(byId(redone.doc.nodes, 'a')).toBeUndefined();
    const again = editorReducer(undone, { type: 'move', ids: ['b'], dx: 1, dy: 0 });
    expect(again.future).toEqual([]);
  });

  it('undo restores a group step by step', () => {
    const { state } = seed();
    const grouped = editorReducer(state, { type: 'group', ids: ['a', 'b'] });
    expect(editorReducer(grouped, { type: 'undo' }).doc).toEqual(state.doc);
  });

  it('select does not touch history', () => {
    const { state } = seed();
    const next = editorReducer(state, { type: 'select', ids: ['a'] });
    expect(next.past.length).toBe(0);
    expect(next.selection).toEqual(['a']);
  });

  it('caps history at 100 entries', () => {
    let state = seed().state;
    for (let i = 0; i < 120; i += 1) {
      state = editorReducer(state, { type: 'move', ids: ['a'], dx: 1, dy: 0 });
    }
    expect(state.past.length).toBe(100);
  });

  it('duplicates a board at another size as an independent board', () => {
    const { state } = seed();
    const next = editorReducer(state, { type: 'duplicateBoardAtSize', boardId: 'b1', width: 375 });
    const [src, copy] = next.doc.nodes;
    expect(src).toBe(state.doc.nodes[0]);
    expect(copy.w).toBe(375);
    expect(copy.h).toBe(900);
    expect(copy.x).toBe(1440 + 80);
    expect(copy.y).toBe(src.y);
    expect(copy.name).toBe('Home · 375');
    const ids = new Set<string>();
    const collect = (n: DesignNode) => {
      ids.add(n.id);
      n.children?.forEach(collect);
    };
    collect(src);
    expect(copy.id).not.toBe(src.id);
    expect(copy.children?.every((c) => !ids.has(c.id))).toBe(true);
    expect(copy.children?.length).toBe(2);
  });

  it('paste gives fresh ids and offsets to the target', () => {
    const { state } = seed();
    const next = editorReducer(state, {
      type: 'paste',
      nodes: [rect('a', 10, 10)],
      at: { x: 200, y: 300, parentId: 'b1' },
    });
    const pasted = next.doc.nodes[0].children!.at(-1)!;
    expect(pasted.id).not.toBe('a');
    expect({ x: pasted.x, y: pasted.y }).toEqual({ x: 200, y: 300 });
  });

  it('reorder moves a node to another position in the same parent', () => {
    const { state } = seed();
    const next = editorReducer(state, { type: 'reorder', id: 'a', parentId: 'b1', index: 2 });
    expect(next.doc.nodes[0].children?.map((n) => n.id)).toEqual(['b', 'a']);
  });

  it('measure updates text size without history', () => {
    const t = createNode('text', { id: 't', w: 10, h: 10 });
    let state = initialEditorState({ schema: 1, nodes: [t] });
    state = editorReducer(state, { type: 'measure', sizes: { t: { w: 80, h: 22 } } });
    expect(state.doc.nodes[0].w).toBe(80);
    expect(state.past.length).toBe(0);
  });

  it('measure settles on a copy of a text component, which keeps its own box', () => {
    const copy = createNode('instance', { id: 'copy', w: 280, h: 24, componentId: 'c' });
    const state = initialEditorState({ schema: 1, nodes: [copy] });
    expect(editorReducer(state, { type: 'measure', sizes: { copy: { w: 280, h: 21 } } })).toBe(state);
  });
});

describe('paths and booleans', () => {
  const rectNode = (id: string, x: number, w: number) => createNode('rect', { id, x, y: 0, w, h: 100 });
  const withShapes = () => {
    let s = initialEditorState({ schema: 1, nodes: [rectNode('a', 0, 100), createNode('ellipse', { id: 'b', x: 25, y: 25, w: 50, h: 50 })] });
    s = editorReducer(s, { type: 'booleanize', ids: ['a', 'b'], op: 'difference' });
    return s;
  };

  it('wraps shapes in a boolean with a cached outline, in one undo step', () => {
    const s = withShapes();
    expect(s.doc.nodes).toHaveLength(1);
    const bool = s.doc.nodes[0];
    expect(bool.type).toBe('bool');
    expect(bool.bool!.d).not.toBe('');
    expect(bool.children).toHaveLength(2);
    expect(editorReducer(s, { type: 'undo' }).doc.nodes).toHaveLength(2);
  });

  it('recomputes the boolean when a child moves', () => {
    const s = withShapes();
    const before = s.doc.nodes[0].bool!.d;
    const moved = editorReducer(s, { type: 'move', ids: ['b'], dx: 80, dy: 0 });
    expect(moved.doc.nodes[0].bool!.d).not.toBe(before);
  });

  it('refuses text with a plain message and changes nothing', () => {
    const doc = { schema: 1 as const, nodes: [rectNode('a', 0, 10), createNode('text', { id: 't' })] };
    const s = editorReducer(initialEditorState(doc), { type: 'booleanize', ids: ['a', 't'], op: 'union' });
    expect(s.doc).toBe(doc);
    expect(s.error).toBe('Boolean shapes work with rectangles, ellipses and paths only.');
  });

  it('keeps an empty intersection as a layer with its sources', () => {
    let s = initialEditorState({ schema: 1, nodes: [rectNode('a', 0, 10), rectNode('b', 100, 10)] });
    s = editorReducer(s, { type: 'booleanize', ids: ['a', 'b'], op: 'intersection' });
    expect(s.doc.nodes[0].bool!.d).toBe('');
    expect(s.doc.nodes[0].children).toHaveLength(2);
  });

  it('flattens a boolean into a childless path, undoable', () => {
    const bool = withShapes();
    const s = editorReducer(bool, { type: 'flatten', id: bool.doc.nodes[0].id });
    expect(s.doc.nodes[0].type).toBe('path');
    expect(s.doc.nodes[0].children).toBeUndefined();
    expect(editorReducer(s, { type: 'undo' }).doc.nodes[0].type).toBe('bool');
  });

  it('creates a closed path from pen points and keeps its curve', () => {
    const pts = [
      { x: 10, y: 10, ix: 0, iy: 0, ox: 0, oy: 0 },
      { x: 110, y: 10, ix: -20, iy: 0, ox: 20, oy: 0 },
      { x: 110, y: 110, ix: 0, iy: 0, ox: 0, oy: 0 },
      { x: 10, y: 110, ix: 0, iy: 0, ox: 0, oy: 0 },
    ];
    const s = editorReducer(initialEditorState(), { type: 'createPath', points: pts, closed: true });
    const node = s.doc.nodes[0];
    expect(node.type).toBe('path');
    expect(node.path!.closed).toBe(true);
    expect(node.path!.d).toContain('C');
    expect(s.selection).toEqual([node.id]);
  });
});

describe('layout actions', () => {
  const flexSeed = () => {
    const { state } = seed();
    return state;
  };

  it('wraps a selection in a flex board ordered by position', () => {
    const next = editorReducer(flexSeed(), { type: 'wrapInFlexLayout', ids: ['b', 'a'] });
    const wrapper = byId(next.doc.nodes, next.selection[0])!;
    expect(wrapper.layout?.type).toBe('flex');
    expect(wrapper.layout && wrapper.layout.type === 'flex' && wrapper.layout.direction).toBe('row');
    expect(wrapper.children!.map((c) => c.id)).toEqual(['a', 'b']);
    expect(byId(next.doc.nodes, 'b1')!.children!.map((c) => c.id)).toEqual([wrapper.id]);
  });

  it('keeps child boxes when the layout is removed', () => {
    let s = editorReducer(flexSeed(), { type: 'setLayout', boardId: 'b1', layout: defaultFlex() });
    s = editorReducer(s, { type: 'setLayoutItem', id: 'a', patch: { sizingH: 'fill' } });
    s = editorReducer(s, { type: 'applyMeasuredBoxes', boxes: { a: { x: 0, y: 0, w: 400, h: 50 } } });
    s = editorReducer(s, { type: 'setLayout', boardId: 'b1', layout: null });
    const a = byId(s.doc.nodes, 'a')!;
    expect([a.x, a.w, a.layoutItem]).toEqual([0, 400, undefined]);
    expect(byId(s.doc.nodes, 'b1')!.layout).toBeUndefined();
  });

  it('reorders children in a layout', () => {
    const s = editorReducer(flexSeed(), { type: 'reorderInLayout', id: 'b', index: 0 });
    expect(byId(s.doc.nodes, 'b1')!.children!.map((c) => c.id)).toEqual(['b', 'a']);
  });

  it('applies constraints when duplicating at size', () => {
    let s = flexSeed();
    s = editorReducer(s, { type: 'setConstraints', id: 'b', constraints: { h: 'right', v: 'top' } });
    s = editorReducer(s, { type: 'duplicateBoardAtSize', boardId: 'b1', width: 375 });
    const copy = byId(s.doc.nodes, s.selection[0])!;
    const b = copy.children!.find((c) => c.name === 'b')!;
    expect(b.x).toBe(375 - (1440 - 130) - 30);
  });

  it('does not push history for measured boxes', () => {
    const s0 = editorReducer(flexSeed(), { type: 'setLayout', boardId: 'b1', layout: defaultFlex() });
    const s1 = editorReducer(s0, { type: 'applyMeasuredBoxes', boxes: { a: { x: 5, y: 5, w: 60, h: 50 } } });
    expect(s1.past.length).toBe(s0.past.length);
    expect(byId(s1.doc.nodes, 'a')!.w).toBe(60);
  });

  it('resizing a board moves constrained children', () => {
    let s = editorReducer(flexSeed(), { type: 'setConstraints', id: 'a', constraints: { h: 'right', v: 'top' } });
    s = editorReducer(s, { type: 'resize', id: 'b1', rect: { x: 0, y: 0, w: 1000, h: 900 } });
    expect(byId(s.doc.nodes, 'a')!.x).toBe(10 - 440);
  });
});

describe('components', () => {
  it('createComponent marks a single node as the main and wraps several in a board', () => {
    const { state } = seed();
    const one = editorReducer(state, { type: 'createComponent', ids: ['a'], componentId: 'c1' });
    expect(byId(one.doc.nodes, 'a')?.mainComponentId).toBe('c1');
    const many = editorReducer(state, { type: 'createComponent', ids: ['a', 'b'], componentId: 'c2' });
    const wrapper = many.doc.nodes[0].children!.find((n) => n.mainComponentId === 'c2')!;
    expect(wrapper.type).toBe('board');
    expect(wrapper.children!.map((n) => n.id)).toEqual(['a', 'b']);
    expect(wrapper.children![0].x).toBe(0);
    expect(many.selection).toEqual([wrapper.id]);
  });

  it('refuses to make a main inside another main', () => {
    const { state } = seed();
    const s1 = editorReducer(state, { type: 'createComponent', ids: ['b1'], componentId: 'c1' });
    expect(editorReducer(s1, { type: 'createComponent', ids: ['a'], componentId: 'c2' })).toBe(s1);
  });

  it('duplicating a main places a copy, not a second main', () => {
    const { state } = seed();
    const s1 = editorReducer(state, { type: 'createComponent', ids: ['a'], componentId: 'c1' });
    const s2 = editorReducer(s1, { type: 'duplicate', ids: ['a'] });
    const made = byId(s2.doc.nodes, s2.selection[0])!;
    expect(made.type).toBe('instance');
    expect(made.componentId).toBe('c1');
  });

  it('setOverride and resetOverrides are single undo steps', () => {
    const { state } = seed();
    const inst: DesignNode = { ...createNode('rect', { id: 'i1' }), type: 'instance', componentId: 'c1', overrides: {} };
    let s = editorReducer(state, { type: 'add', node: inst });
    s = editorReducer(s, { type: 'setOverride', id: 'i1', key: 'a', patch: { opacity: 0.5 } });
    expect(byId(s.doc.nodes, 'i1')?.overrides?.a?.opacity).toBe(0.5);
    s = editorReducer(s, { type: 'resetOverrides', id: 'i1' });
    expect(byId(s.doc.nodes, 'i1')?.overrides).toEqual({});
    s = editorReducer(s, { type: 'undo' });
    expect(byId(s.doc.nodes, 'i1')?.overrides?.a?.opacity).toBe(0.5);
  });
});
