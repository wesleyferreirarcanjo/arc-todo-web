import { describe, expect, it } from 'vitest';
import type { DesignNode } from '../../types/design';
import { createNode } from './nodeDefaults';
import { contrastRatio, diagnose, groupFindings, type Box, type Measured } from './diagnostics';

/** Boxes straight from the doc geometry: enough for absolute layers in one board. */
function measure(root: DesignNode, extra: Partial<Measured> = {}): Measured {
  const boxes = new Map<string, Box>();
  const walk = (n: DesignNode, ox: number, oy: number) => {
    boxes.set(n.id, { x: ox + n.x, y: oy + n.y, w: n.w, h: n.h });
    n.children?.forEach((c) => walk(c, ox + n.x, oy + n.y));
  };
  walk(root, 0, 0);
  return { boxes, truncated: new Set(), brokenImages: new Set(), ...extra };
}

const text = (id: string, extra: Partial<DesignNode> = {}) =>
  createNode('text', { id, name: id, x: 20, y: 20, w: 120, h: 22, ...extra });

describe('diagnose', () => {
  it('returns no issues for a clean board', () => {
    const root = createNode('board', { id: 'b', w: 390, h: 200, children: [
      createNode('rect', { id: 'card', x: 10, y: 10, w: 200, h: 80, fill: { color: '#FFFFFF', opacity: 1 } }),
      text('title'),
    ] });
    expect(diagnose(root, measure(root))).toEqual([]);
  });

  it('reports clipped text, low contrast, a missing main and overlapping layers', () => {
    const placeholder = createNode('rect', { id: 'copy', name: 'Copy', x: 200, y: 100, w: 60, h: 40,
      view: { instanceOf: 'gone', deleted: true, overridden: [] } });
    const root = createNode('board', { id: 'b', w: 390, h: 200, children: [
      text('faint', { text: { ...createNode('text').text!, color: '#CCCCCC', autoSize: 'fixed' } }),
      text('cut'),
      createNode('rect', { id: 'a', x: 250, y: 150, w: 60, h: 30 }),
      createNode('rect', { id: 'b2', x: 280, y: 160, w: 60, h: 30 }),
      createNode('rect', { id: 'edge', x: 370, y: 10, w: 60, h: 30 }),
      placeholder,
    ] });
    const codes = diagnose(root, measure(root, { truncated: new Set(['cut']) })).map((f) => `${f.severity}:${f.code}:${f.nodeId}`);
    expect(codes).toEqual(expect.arrayContaining([
      'error:contrast:faint', 'error:text-truncated:cut', 'error:missing-main:copy',
      'review:overlap:b2', 'warning:clipped:edge',
    ]));
  });

  it('respects declared intent: visible overflow, absolute overlays and stacked layers', () => {
    const overlay = createNode('rect', { id: 'badge', x: 0, y: 0, w: 40, h: 40, layoutItem: { sizingH: 'fixed', sizingV: 'fixed', absolute: true } });
    const root = createNode('board', { id: 'b', w: 200, h: 100, clip: false, layout: {
      type: 'flex', direction: 'row', wrap: false, gap: { row: 0, column: 0 }, padding: [0, 0, 0, 0],
      alignItems: 'start', justifyContent: 'start', alignContent: 'start' },
    children: [createNode('rect', { id: 'item', x: 0, y: 0, w: 60, h: 60 }), overlay,
      createNode('rect', { id: 'wide', x: 150, y: 0, w: 120, h: 40 })] });
    expect(diagnose(root, measure(root))).toEqual([]);
  });

  it('skips contrast on unknown backgrounds and hidden layers', () => {
    const root = createNode('board', { id: 'b', w: 200, h: 100, fill: null, children: [
      text('t', { text: { ...createNode('text').text!, color: '#EEEEEE' } }),
      text('hidden', { visible: false, text: { ...createNode('text').text!, color: '#FFFFFF' } }),
    ] });
    expect(diagnose(root, measure(root, { truncated: new Set(['hidden']) }))).toEqual([]);
  });
});

it('computes WCAG contrast and groups repeated findings with counts first', () => {
  expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 0);
  expect(contrastRatio('red', '#FFFFFF')).toBeNull();
  const region = { x: 0, y: 0, w: 10, h: 10 };
  const groups = groupFindings([
    { code: 'overlap', severity: 'review', nodeId: 'o', message: 'o', region },
    { code: 'contrast', severity: 'error', nodeId: 'a', message: 'A low', region },
    { code: 'contrast', severity: 'error', nodeId: 'b', message: 'B low', region: { x: 20, y: 20, w: 5, h: 5 } },
  ]);
  expect(groups[0]).toMatchObject({ code: 'contrast', count: 2, nodeIds: ['a', 'b'], region: { x: 0, y: 0, w: 25, h: 25 } });
  expect(groups[1].code).toBe('overlap');
});
