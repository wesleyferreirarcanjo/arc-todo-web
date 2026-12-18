import { expect, it } from 'vitest';
import type { DesignMotion } from '../../types/design';
import { evaluateMotion } from './motion';
import { exportMotion } from './motionExport';
import { createNode } from './nodeDefaults';

const motion = (extra: Partial<DesignMotion> = {}): DesignMotion => ({
  id: 'm1', name: 'Fade', trigger: { kind: 'load' }, presetId: 'p', delay: 50,
  tracks: [{ id: 't1', targetId: 'a', property: 'opacity', keyframes: [{ offset: 0, value: 0 }, { offset: 1, value: 1 }] }],
  ...extra,
});
const board = (m: DesignMotion[]) => createNode('board', { id: 'b', children: [createNode('rect', { id: 'a' })], motion: m });

/** Linear interpolation of exported numeric keyframes, as a browser would play a `linear` segment. */
function play(tr: ReturnType<typeof exportMotion>['tracks'][0], ms: number) {
  const q = Math.min(1, Math.max(0, (ms - tr.delay) / tr.duration));
  const k = tr.keyframes;
  const i = Math.max(0, k.findIndex((x, j) => k[j + 1] && k[j + 1].offset >= q));
  const s = (q - k[i].offset) / (k[i + 1].offset - k[i].offset);
  return Number(k[i].value) + (Number(k[i + 1].value) - Number(k[i].value)) * s;
}

it('follows a linked preset duration, keeps an explicit override and matches the evaluator at start, midpoint and finish', () => {
  const presets = [{ id: 'p', name: 'Quick', duration: 400, easing: 'linear' as const }];
  const b = board([motion()]);
  const doc = { schema: 1 as const, nodes: [b] };
  for (const format of ['css', 'waapi'] as const) {
    const out = exportMotion(b, 'm1', format, presets);
    expect(out.tracks[0]).toMatchObject({ duration: 400, delay: 50, iterations: 1, direction: 'normal' });
    for (const ms of [50, 250, 450]) {
      expect(play(out.tracks[0], ms)).toBeCloseTo(evaluateMotion(doc, { kind: 'load' }, ms, false, presets).layers.a.opacity!, 6);
    }
  }
  presets[0].duration = 800;
  expect(exportMotion(b, 'm1', 'css', presets).tracks[0].duration).toBe(800);
  expect(exportMotion(board([motion({ duration: 300 })]), 'm1', 'css', presets).tracks[0].duration).toBe(300);
});

it('writes CSS keyframes with explicit offsets, reduced motion and escaped names', () => {
  const css = exportMotion(board([motion({ id: 'm"1}', duration: 400 })]), 'm"1}', 'css').code;
  expect(css).toContain('@keyframes arc-m_1_-0');
  expect(css).toContain('0% { opacity: 0; animation-timing-function: linear; }');
  expect(css).toContain('100% { opacity: 1;');
  expect(css).toContain('.is-playing [data-motion="a"]');
  expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*arc-m_1_-0 0ms linear 0ms/);
  expect(css).not.toContain('m"1}');
});

it('warns about spring approximation and triggers the export cannot start by itself', () => {
  const out = exportMotion(board([motion({ trigger: { kind: 'click', sourceId: 'a' }, easing: { type: 'spring', stiffness: 170, damping: 12, mass: 1 } })]), 'm1', 'waapi');
  expect(out.code).toContain('linear(0,');
  expect(out.code).toContain('el.animate(');
  expect(out.warnings.join(' ')).toMatch(/approximate/);
  expect(out.warnings.join(' ')).toMatch(/click handler/);
  expect(exportMotion(board([]), 'gone', 'css').warnings).toEqual(['This motion no longer exists.']);
});
