import { describe, expect, it } from 'vitest';
import type { DesignDoc, DesignNode } from '../../types/design';
import { editorReducer, initialEditorState } from './editorReducer';
import { createNode } from './nodeDefaults';
import {
  acceptChanges,
  applyOps,
  buildSelectionContext,
  checkOps,
  conflictBetween,
  CONNECT_PROMPT,
  impactOf,
  initialReview,
  missingPins,
  projectReview,
  reviewReducer,
  scopeOps,
  type DesignOp,
  type ReviewChange,
  type ReviewState,
} from './review';

const COMP = '11111111-1111-4111-8111-111111111111';

function seed(): DesignDoc {
  const label = (id: string, content: string) =>
    createNode('text', { id, name: id, text: { ...createNode('text').text!, content } });
  const main = createNode('board', { id: 'main', name: 'Button', mainComponentId: COMP, children: [label('main-label', 'Buy')] });
  const copy = (id: string, x: number): DesignNode =>
    createNode('instance', { id, name: id, x, componentId: COMP, overrides: {}, children: undefined });
  const board = createNode('board', {
    id: 'b1',
    name: 'Home',
    children: [label('t1', 'Hello'), label('t2', 'Hello'), createNode('rect', { id: 'r1', name: 'Card' }), copy('c1', 0), copy('c2', 200), copy('c3', 400)],
  });
  return { schema: 1, nodes: [board, main] };
}

let n = 0;
const change = (ops: DesignOp[], extra: Partial<ReviewChange> = {}): ReviewChange => ({
  id: `ch${(n += 1)}`,
  label: `Change ${n}`,
  source: 'paste',
  ops,
  enabled: true,
  baseVersion: 3,
  scope: 'instance',
  ...extra,
});
const setText = (id: string, content: string): DesignOp => ({ op: 'update', id, patch: { text: { content } as never } });
const setFill = (id: string, color: string): DesignOp => ({ op: 'update', id, patch: { fill: { color, opacity: 1 } } });

const find = (doc: DesignDoc, id: string): DesignNode | undefined => {
  const walk = (ns: DesignNode[]): DesignNode | undefined => {
    for (const x of ns) {
      if (x.id === id) return x;
      const hit = x.children && walk(x.children);
      if (hit) return hit;
    }
    return undefined;
  };
  return walk(doc.nodes);
};

const withChanges = (state: ReviewState, changes: ReviewChange[]) =>
  changes.reduce((s, c) => reviewReducer(s, { type: 'addChange', change: c }), state);

describe('review isolation', () => {
  it('projects a label change without touching the editor doc or its autosave input', () => {
    const base = seed();
    const before = JSON.stringify(base);
    const editor = initialEditorState(base);
    const state = withChanges(initialReview(), [change([setText('t1', 'Proposed')])]);
    const branch = state.branches[0];
    const { doc, issues } = projectReview(editor.doc, branch);
    expect(issues).toEqual([]);
    expect(find(doc, 't1')?.text?.content).toBe('Proposed');
    // Autosave saves editor.doc: it is the same object and content as before.
    expect(editor.doc).toBe(base);
    expect(JSON.stringify(editor.doc)).toBe(before);
  });

  it('only Accept puts the change into the editor, as one undoable step', () => {
    const base = seed();
    const state = withChanges(initialReview(), [change([setText('t1', 'Proposed')])]);
    const result = acceptChanges(base, 3, state.branches[0], new Set([state.branches[0].changes[0].id]));
    if ('error' in result) throw new Error(result.error);
    const next = editorReducer(initialEditorState(base), { type: 'replaceDoc', doc: result.doc });
    expect(find(next.doc, 't1')?.text?.content).toBe('Proposed');
    expect(find(next.doc, 't1')?.text?.fontSize).toBe(16);
    expect(editorReducer(next, { type: 'undo' }).doc).toBe(base);
  });

  it('refuses a proposal made for an older page version', () => {
    const state = withChanges(initialReview(), [change([setText('t1', 'Old')], { baseVersion: 2 })]);
    const result = acceptChanges(seed(), 3, state.branches[0], new Set([state.branches[0].changes[0].id]));
    expect(result).toMatchObject({ stale: true });
  });
});

describe('alternatives', () => {
  it('compares three alternatives, branches one and combines compatible edits', () => {
    let state = initialReview();
    const a = change([setFill('r1', '#FF0000')]);
    const b = change([setText('t1', 'From B')]);
    const c = change([setText('t2', 'From C')]);
    state = withChanges(state, [a]);
    const aId = state.activeId;
    state = reviewReducer(state, { type: 'addBranch', name: 'B', changes: [b] });
    state = reviewReducer(state, { type: 'addBranch', name: 'C', changes: [c] });
    const cId = state.activeId;
    expect(state.branches).toHaveLength(3);
    state = reviewReducer(state, { type: 'selectBranch', branchId: aId });
    state = reviewReducer(state, { type: 'fork', branchId: state.branches[1].id });
    state = reviewReducer(state, { type: 'combine', fromId: aId, prefer: 'current' });
    state = reviewReducer(state, { type: 'combine', fromId: cId, prefer: 'current' });
    const fork = state.branches.find((x) => x.id === state.activeId)!;
    const doc = projectReview(seed(), fork).doc;
    expect(find(doc, 'r1')?.fill?.color).toBe('#FF0000');
    expect(find(doc, 't1')?.text?.content).toBe('From B');
    expect(find(doc, 't2')?.text?.content).toBe('From C');
    // Sibling branches keep their own changes.
    expect(state.branches[1].changes.map((x) => x.id)).toEqual([b.id]);
  });

  it('keeps both sides of a conflicting label and lets the designer choose', () => {
    const mine = change([setText('t1', 'Mine')]);
    const theirs = change([setText('t1', 'Theirs')]);
    expect(conflictBetween(mine, theirs)).toMatch(/Both change t1/);
    let state = withChanges(initialReview(), [mine]);
    const target = state.activeId;
    state = reviewReducer(state, { type: 'addBranch', name: 'B', changes: [theirs] });
    const source = state.activeId;
    state = reviewReducer(state, { type: 'selectBranch', branchId: target });
    const keep = reviewReducer(state, { type: 'combine', fromId: source, prefer: 'current' });
    const kept = keep.branches.find((x) => x.id === target)!.changes;
    expect(kept.map((x) => [x.id, x.enabled])).toEqual([[mine.id, true], [theirs.id, false]]);
    const use = reviewReducer(state, { type: 'combine', fromId: source, prefer: 'incoming' });
    const used = use.branches.find((x) => x.id === target)!;
    expect(used.changes.map((x) => [x.id, x.enabled])).toEqual([[mine.id, false], [theirs.id, true]]);
    expect(find(projectReview(seed(), used).doc, 't1')?.text?.content).toBe('Theirs');
  });

  it('toggles, rejects, undoes and resets without losing sibling work', () => {
    const a = change([setFill('r1', '#00FF00')]);
    let state = withChanges(initialReview(), [a]);
    state = reviewReducer(state, { type: 'toggle', changeId: a.id });
    expect(projectReview(seed(), state.branches[0]).doc.nodes[0]).toEqual(seed().nodes[0]);
    state = reviewReducer(state, { type: 'reject', changeId: a.id });
    expect(state.branches[0].changes).toEqual([]);
    state = reviewReducer(state, { type: 'undo' });
    expect(state.branches[0].changes).toHaveLength(1);
    state = reviewReducer(state, { type: 'reset' });
    expect(state.branches[0].changes).toEqual([]);
    state = reviewReducer(state, { type: 'undo' });
    expect(state.branches[0].changes).toHaveLength(1);
  });

  it('reports a change whose target was deleted instead of dropping it', () => {
    const del = change([{ op: 'delete', id: 't1' }]);
    const edit = change([setText('t1', 'Late')]);
    expect(conflictBetween(del, edit)).toMatch(/deletes layer t1/);
    const state = withChanges(initialReview(), [del, edit]);
    const { issues } = projectReview(seed(), state.branches[0]);
    expect(issues).toEqual([{ changeId: edit.id, message: expect.stringMatching(/no longer exists/) }]);
  });
});

describe('scope and acceptance', () => {
  it('defaults to one copy, and can reach the main or every copy', () => {
    const base = seed();
    const recolor = change([setText('c2/main-label', 'Sale')]);
    const one = applyOps(base, (scopeOps(base, recolor.ops, 'instance') as { ops: DesignOp[] }).ops);
    if ('error' in one) throw new Error(one.error);
    expect(find(one.doc, 'c2')?.overrides).toEqual({ 'main-label': { text: { content: 'Sale' } } });
    expect(find(one.doc, 'c1')?.overrides).toEqual({});
    expect(impactOf(base, { ...recolor, scope: 'instance' })).toEqual({ count: 1, copies: 0 });
    expect(impactOf(base, { ...recolor, scope: 'all' })).toEqual({ count: 3, copies: 0 });
    expect(impactOf(base, { ...recolor, scope: 'main' })).toEqual({ count: 1, copies: 3 });
    const main = scopeOps(base, recolor.ops, 'main') as { ops: DesignOp[] };
    expect(main.ops).toEqual([{ op: 'update', id: 'main-label', patch: { text: { content: 'Sale' } } }]);
  });

  it('a copy cannot change inner geometry', () => {
    const r = applyOps(seed(), [{ op: 'update', id: 'c1/main-label', patch: { x: 4 } }]);
    expect(r).toMatchObject({ error: expect.stringMatching(/can't change "x"/) });
  });

  it('accepts color alone and blocks a change that needs an unselected one', () => {
    const color = change([setFill('r1', '#123456')]);
    const label = change([setText('t1', 'Nope')]);
    const add = change([{ op: 'add', parent_id: 'b1', node: { id: 'new1', type: 'rect' } }]);
    const tweak = change([setFill('new1', '#ABCDEF')]);
    const state = withChanges(initialReview(), [color, label, add, tweak]);
    const branch = state.branches[0];
    const ok = acceptChanges(seed(), 3, branch, new Set([color.id]));
    if ('error' in ok) throw new Error(ok.error);
    expect(find(ok.doc, 'r1')?.fill?.color).toBe('#123456');
    expect(find(ok.doc, 't1')?.text?.content).toBe('Hello');
    expect(acceptChanges(seed(), 3, branch, new Set([tweak.id]))).toMatchObject({ error: expect.stringMatching(/needs/) });
  });

  it('rejects malformed and prototype-polluting operations atomically', () => {
    expect(checkOps([{ op: 'update', id: 't1', patch: JSON.parse('{"__proto__":{"x":1}}') }])).toMatch(/reserved key/);
    expect(checkOps([{ op: 'update', id: 't1', patch: { x: Number.NaN } }])).toMatch(/invalid number/);
    expect(checkOps([{ op: 'explode', id: 't1' }])).toMatch(/unknown change/);
    const base = seed();
    const before = JSON.stringify(base);
    const r = applyOps(base, [setText('t1', 'ok'), { op: 'delete', id: 'missing' }]);
    expect(r).toHaveProperty('error');
    expect(JSON.stringify(base)).toBe(before);
  });
});

describe('selection context', () => {
  it('gives two identical nested labels distinct pins and references without unrelated layers', () => {
    let state = reviewReducer(initialReview(), { type: 'addPins', nodeIds: ['t1', 't2'] });
    state = reviewReducer(state, { type: 'setNote', n: 2, note: 'Match the weight of @1 and @9' });
    const ctx = buildSelectionContext({ id: 'p1', name: 'Home', version: 3 }, seed(), state);
    expect(ctx.pins.map((p) => [p.n, p.node_id])).toEqual([[1, 't1'], [2, 't2']]);
    expect(ctx.pins[1].references).toEqual([1]);
    const json = JSON.stringify(ctx);
    expect(json).not.toContain('"main"');
    expect(json).toContain('"b1"');
  });

  it('keeps the note of a pin whose layer disappeared', () => {
    let state = reviewReducer(initialReview(), { type: 'addPins', nodeIds: ['gone'] });
    state = reviewReducer(state, { type: 'setNote', n: 1, note: 'Keep me' });
    expect(missingPins(state.pins, seed())).toEqual(new Set([1]));
    const ctx = buildSelectionContext({ id: 'p1', name: 'Home', version: 3 }, seed(), state);
    expect(ctx.pins[0]).toMatchObject({ missing: true, note: 'Keep me' });
  });
});

describe('CONNECT_PROMPT', () => {
  it('is the exact line the arc-todo-design skill parses', () => {
    expect(CONNECT_PROMPT('AB12CD', 'o1', 'p1')).toBe(
      'Use the arc-todo-design skill to answer my Arc Todo design review. Code: AB12CD. Organization: o1. Project: p1.',
    );
  });
});
