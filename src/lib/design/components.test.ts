import { describe, expect, it } from 'vitest';
import type { DesignComponent, DesignNode } from '../../types/design';
import {
  collectMains,
  createInstanceNode,
  detachInstance,
  mergeComponents,
  overridePatch,
  resetOverrides,
  resolveDoc,
  resolveInstance,
  setOverride,
  swapInstance,
  wouldCreateCycle,
  type ComponentMap,
} from './components';
import { createNode } from './nodeDefaults';

const text = (id: string, content: string) =>
  createNode('text', { id, text: { ...createNode('text').text!, content, color: '#111111' } });

function mainButton(id = 'c1'): DesignNode {
  return createNode('board', {
    id: 'm1',
    name: 'Button',
    w: 100,
    h: 40,
    mainComponentId: id,
    fill: { color: '#FF0000', opacity: 1 },
    children: [text('t1', 'Hello')],
  });
}

const comp = (id: string, tree: DesignNode): DesignComponent => ({
  id,
  name: tree.name,
  path: '',
  main_page_id: 'p1',
  main_node_id: tree.id,
  tree,
  deleted_at: null,
  updated_at: '',
});

const mapOf = (...c: DesignComponent[]): ComponentMap => new Map(c.map((x) => [x.id, x]));
const none = new Map<string, DesignNode>();

describe('components', () => {
  it('applies a text override and keeps the main fill', () => {
    const main = mainButton();
    const inst = setOverride(createInstanceNode(comp('c1', main), { x: 0, y: 0 }), 't1', { text: { content: 'Save' } as never });
    const r = resolveInstance(inst, mapOf(comp('c1', main)), none);
    expect(r.children![0].text!.content).toBe('Save');
    expect(r.children![0].text!.color).toBe('#111111');
    expect(r.fill!.color).toBe('#FF0000');
    expect(r.children![0].id).toBe(`${inst.id}/t1`);
  });

  it('follows main changes unless the field is overridden', () => {
    const inst = createInstanceNode(comp('c1', mainButton()), { x: 0, y: 0 });
    const changed = { ...mainButton(), fill: { color: '#00FF00', opacity: 1 } };
    expect(resolveInstance(inst, mapOf(comp('c1', changed)), none).fill!.color).toBe('#00FF00');
    const pinned = setOverride(inst, 'm1', { fill: { color: '#0000FF', opacity: 1 } });
    expect(resolveInstance(pinned, mapOf(comp('c1', changed)), none).fill!.color).toBe('#0000FF');
  });

  it('prefers the live main over the snapshot', () => {
    const inst = createInstanceNode(comp('c1', mainButton()), { x: 0, y: 0 });
    const live = { ...mainButton(), fill: { color: '#123456', opacity: 1 } };
    const r = resolveInstance(inst, mapOf(comp('c1', mainButton())), new Map([['c1', live]]));
    expect(r.fill!.color).toBe('#123456');
  });

  it('resetOverrides removes only the given key', () => {
    let inst = createInstanceNode(comp('c1', mainButton()), { x: 0, y: 0 });
    inst = setOverride(setOverride(inst, 't1', { text: { content: 'A' } as never }), 'm1', { opacity: 0.5 });
    const one = resetOverrides(inst, 't1');
    expect(Object.keys(one.overrides!)).toEqual(['m1']);
    expect(resetOverrides(inst).overrides).toEqual({});
  });

  it('detach leaves normal nodes with fresh ids', () => {
    const inst = createInstanceNode(comp('c1', mainButton()), { x: 5, y: 6 });
    const resolved = resolveInstance(inst, mapOf(comp('c1', mainButton())), none);
    const d = detachInstance(inst, resolved);
    expect(d.componentId).toBeUndefined();
    expect(d.view).toBeUndefined();
    expect(d.type).toBe('board');
    expect(d.children![0].id).not.toBe('t1');
    expect(d.children![0].id).not.toContain('/');
  });

  it('swap keeps the box and drops unknown override ids', () => {
    const other = createNode('board', { id: 'm2', name: 'Ghost', w: 10, h: 10, mainComponentId: 'c2', children: [text('t9', 'x')] });
    let inst = createInstanceNode(comp('c1', mainButton()), { x: 3, y: 4 });
    inst = { ...inst, w: 77, h: 33 };
    inst = setOverride(setOverride(inst, 't1', { opacity: 0.4 }), 't9', { opacity: 0.2 });
    const s = swapInstance(inst, 'c2', mapOf(comp('c2', other)));
    expect([s.x, s.y, s.w, s.h, s.componentId]).toEqual([3, 4, 77, 33, 'c2']);
    expect(Object.keys(s.overrides!)).toEqual(['t9']);
  });

  it('scales content to the copy box', () => {
    const inst = { ...createInstanceNode(comp('c1', mainButton()), { x: 0, y: 0 }), w: 200, h: 80 };
    const r = resolveInstance(inst, mapOf(comp('c1', mainButton())), none);
    expect(r.w).toBe(200);
  });

  it('keeps fixed layers in an auto layout at their own size when a copy is resized', () => {
    const iconComp = comp('i', createNode('board', { id: 'mi', w: 16, h: 16, mainComponentId: 'i', children: [createNode('rect', { id: 'p', w: 16, h: 16 })] }));
    const icon = { ...createInstanceNode(iconComp, { x: 0, y: 0 }), id: 'icon' };
    const item = (sizingH: 'fixed' | 'fill', absolute = false) => ({ sizingH, sizingV: 'fixed' as const, absolute });
    const main = createNode('board', {
      id: 'mb', w: 100, h: 40, mainComponentId: 'b',
      layout: { type: 'flex', direction: 'row', wrap: false, gap: { row: 8, column: 8 }, padding: [0, 0, 0, 0], alignItems: 'center', alignContent: 'start', justifyContent: 'start' },
      children: [
        { ...icon, layoutItem: item('fixed') },
        createNode('rect', { id: 'bar', w: 50, h: 10, layoutItem: item('fill') }),
        createNode('rect', { id: 'badge', w: 10, h: 10, layoutItem: item('fixed', true) }),
      ],
    });
    const map = mapOf(iconComp, comp('b', main));
    const inst = { ...createInstanceNode(comp('b', main), { x: 0, y: 0 }), w: 200 };
    const [fixed, fill, absolute] = resolveInstance(inst, map, none).children!;
    expect([fixed.w, fixed.children![0].w]).toEqual([16, 16]);
    expect(fill.w).toBe(100);
    expect(absolute.w).toBe(20);
    const free = resolveInstance({ ...inst, componentId: 'f' }, mapOf(iconComp, comp('f', { ...main, layout: undefined })), none);
    expect(free.children![0].w).toBe(32);
  });

  it('flags self containment and A to B to A as cycles', () => {
    const a = createNode('board', { id: 'ma', name: 'A', mainComponentId: 'A', children: [] });
    const b = createNode('board', { id: 'mb', name: 'B', mainComponentId: 'B', children: [createInstanceNode(comp('A', a), { x: 0, y: 0 })] });
    const comps = mapOf(comp('A', a), comp('B', b));
    const aWithB = { ...a, children: [createInstanceNode(comp('B', b), { x: 0, y: 0 })] };
    expect(wouldCreateCycle('A', aWithB, comps)).toBe(true);
    const aSelf = { ...a, children: [createInstanceNode(comp('A', a), { x: 0, y: 0 })] };
    expect(wouldCreateCycle('A', aSelf, comps)).toBe(true);
    expect(wouldCreateCycle('A', a, comps)).toBe(false);
  });

  it('resolves a doc and shows a placeholder for a missing component', () => {
    const main = mainButton();
    const inst = createInstanceNode(comp('c1', main), { x: 0, y: 0 });
    const doc = { schema: 1 as const, nodes: [main, inst, { ...inst, id: 'x', componentId: 'gone' }] };
    const live = collectMains(doc.nodes);
    const out = resolveDoc(doc, mergeComponents([], live, 'p1'), live);
    expect(out.nodes[1].type).toBe('board');
    expect(out.nodes[1].view?.instanceOf).toBe('c1');
    expect(out.nodes[2].type).toBe('rect');
  });

  it('keeps only changed override-able fields from a panel patch', () => {
    const t = text('t', 'A');
    const p = overridePatch(t, { x: 5, text: { ...t.text!, content: 'B' }, fill: null });
    expect(p).toEqual({ text: { content: 'B' } });
  });
});
