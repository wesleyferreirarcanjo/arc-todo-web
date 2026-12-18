import { describe, expect, it } from 'vitest';
import type { DesignDoc, DesignMotion, DesignNode } from '../../types/design';
import { createNode } from './nodeDefaults';
import { checkBoardMotion, evaluateMotion, motionStyle, resolveTiming, springAt } from './motion';

const fade = (extra: Partial<DesignMotion> = {}): DesignMotion => ({
  id: 'm1', name: 'Fade in', trigger: { kind: 'load' }, duration: 400,
  tracks: [{ id: 't1', targetId: 'a', property: 'opacity', keyframes: [{ offset: 0, value: 0 }, { offset: 1, value: 1 }] }],
  ...extra,
});
const docWith = (motion: DesignMotion[], kids: DesignNode[] = [createNode('rect', { id: 'a' })]): DesignDoc =>
  ({ schema: 1, nodes: [createNode('board', { id: 'b', children: kids, motion })] });
const at = (doc: DesignDoc, ms: number, reduced = false, id = 'a') =>
  evaluateMotion(doc, { kind: 'load' }, ms, reduced).layers[id];

describe('evaluateMotion', () => {
  it('samples linear opacity at 0, 200 and 400 ms and gives the same value when seeking backwards', () => {
    const doc = docWith([fade()]);
    expect([0, 200, 400].map((ms) => at(doc, ms).opacity)).toEqual([0, 0.5, 1]);
    const forward = at(doc, 300).opacity;
    at(doc, 400);
    expect(at(doc, 300).opacity).toBe(forward);
    expect(at(doc, -50).opacity).toBe(0);
    expect(at(doc, 9999).opacity).toBe(1);
  });

  it('handles repeat boundaries and reversed or alternating playback', () => {
    const twice = docWith([fade({ iterations: 2, direction: 'alternate' })]);
    expect(at(twice, 400).opacity).toBe(1);
    expect(at(twice, 600).opacity).toBe(0.5);
    expect(at(twice, 800).opacity).toBe(0);
    const reverse = docWith([fade({ direction: 'reverse' })]);
    expect(at(reverse, 0).opacity).toBe(1);
    expect(at(reverse, 400).opacity).toBe(0);
  });

  it('resolves delay and stagger before local progress and chains `after` motions', () => {
    const tracks = ['a', 'c'].map((id, i) => ({ id: 't' + i, targetId: id, property: 'opacity' as const,
      keyframes: [{ offset: 0, value: 0 }, { offset: 1, value: 1 }] }));
    const next: DesignMotion = { ...fade(), id: 'm2', name: 'Then', trigger: { kind: 'after', motionId: 'm1' },
      tracks: [{ id: 't9', targetId: 'a', property: 'scale', keyframes: [{ offset: 0, value: 1 }, { offset: 1, value: 2 }] }] };
    const doc = docWith([fade({ delay: 100, stagger: 100, tracks }), next], [createNode('rect', { id: 'a' }), createNode('rect', { id: 'c' })]);
    const f = evaluateMotion(doc, { kind: 'load' }, 300, false);
    expect(f.layers.a.opacity).toBe(0.5);
    expect(f.layers.c.opacity).toBe(0.25);
    expect(f.durationMs).toBe(100 + 100 + 400 + 400);
    expect(at(doc, 800).scale).toBe(1.5);
  });

  it('interpolates color, move and discrete visibility at their keys', () => {
    const doc = docWith([fade({ tracks: [
      { id: 'c', targetId: 'a', property: 'fill', keyframes: [{ offset: 0, value: '#000000' }, { offset: 1, value: '#ffffff' }] },
      { id: 'm', targetId: 'a', property: 'translate', keyframes: [{ offset: 0, value: [0, 0] }, { offset: 1, value: [40, -20] }] },
      { id: 'v', targetId: 'a', property: 'visible', keyframes: [{ offset: 0, value: false }, { offset: 0.5, value: true }] },
    ] })]);
    const mid = at(doc, 200);
    expect(mid.fill).toBe('#808080');
    expect(mid.translate).toEqual([20, -10]);
    expect(mid.visible).toBe(true);
    expect(at(doc, 199).visible).toBe(false);
    expect(motionStyle(mid)).toMatchObject({ translate: '20px -10px', backgroundColor: '#808080', visibility: 'visible' });
  });

  it('samples springs from time alone so repeated runs agree', () => {
    const spring = { type: 'spring' as const, stiffness: 170, damping: 12, mass: 1 };
    const doc = docWith([fade({ easing: spring })]);
    const a = at(doc, 137).opacity;
    expect(at(doc, 137).opacity).toBe(a);
    expect(a).toBeCloseTo(springAt(170, 12, 1, 137), 10);
    expect(at(doc, 400).opacity).toBe(1);
  });

  it('jumps spatial and autoplay motion to the final state under reduced motion and keeps fades on interaction', () => {
    const move = { id: 'mv', targetId: 'a', property: 'translate' as const, keyframes: [{ offset: 0, value: [0, 0] as [number, number] }, { offset: 1, value: [100, 0] as [number, number] }] };
    const auto = docWith([fade({ tracks: [...fade().tracks, move] })]);
    expect(at(auto, 0, true)).toEqual({ opacity: 1, translate: [100, 0] });
    const click = docWith([fade({ trigger: { kind: 'click', sourceId: 'a' }, tracks: [...fade().tracks, move] })]);
    const f = evaluateMotion(click, { kind: 'click', sourceId: 'a' }, 200, true).layers.a;
    expect(f).toEqual({ opacity: 0.5, translate: [100, 0] });
  });

  it('reports missing targets and invalid motion without breaking the others', () => {
    const broken: DesignMotion = { ...fade(), id: 'bad', name: 'Bad', iterations: 0 };
    const gone = fade({ id: 'm3', tracks: [...fade().tracks, { id: 'x', targetId: 'deleted', property: 'opacity', keyframes: [{ offset: 0, value: 0 }] }] });
    const doc = docWith([broken, gone]);
    const f = evaluateMotion(doc, { kind: 'load' }, 200, false);
    expect(f.layers.a.opacity).toBe(0.5);
    expect(f.diagnostics.map((d) => d.code).sort()).toEqual(['invalid-timing', 'missing-target']);
  });

  it('rejects unordered keys, bad curves and `after` loops', () => {
    const board = (motion: DesignMotion[]) => createNode('board', { id: 'b', children: [createNode('rect', { id: 'a' })], motion });
    const codes = (motion: DesignMotion[]) => checkBoardMotion(board(motion)).map((d) => d.code);
    expect(codes([fade()])).toEqual([]);
    expect(codes([fade({ tracks: [{ ...fade().tracks[0], keyframes: [{ offset: 1, value: 0 }, { offset: 0.5, value: 1 }] }] })])).toContain('invalid-keyframes');
    expect(codes([fade({ easing: { type: 'cubic', x1: 2, y1: 0, x2: 0, y2: 1 } })])).toContain('invalid-curve');
    expect(codes([fade({ id: 'x', trigger: { kind: 'after', motionId: 'y' } }), fade({ id: 'y', trigger: { kind: 'after', motionId: 'x' } })])).toContain('cycle');
  });

  it('keeps legacy docs without motion untouched and resolves preset timing under explicit overrides', () => {
    const legacy: DesignDoc = { schema: 1, nodes: [createNode('board', { interaction: { kind: 'button', duration: 150, easing: 'ease' } })] };
    const before = JSON.stringify(legacy);
    expect(evaluateMotion(legacy, { kind: 'load' }, 100, false)).toEqual({ layers: {}, diagnostics: [], durationMs: 0 });
    expect(JSON.stringify(legacy)).toBe(before);
    const presets = [{ id: 'p', name: 'Quick', duration: 200, easing: 'ease-out' as const }];
    expect(resolveTiming({ presetId: 'p', duration: 500 }, presets)).toMatchObject({ duration: 500, easing: 'ease-out' });
    expect(resolveTiming({ presetId: 'p' }, presets).duration).toBe(200);
  });
});
