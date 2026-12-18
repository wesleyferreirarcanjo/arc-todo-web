import { expect, it } from 'vitest';
import { createNode } from './nodeDefaults';
import { resolveMatches } from './motionMatches';

const board = (id: string, kids: [string, string][]) =>
  createNode('board', { id, children: kids.map(([kid, name]) => createNode('rect', { id: kid, name })) });

it('pairs a thumbnail with its detail by unique name and fades the rest', () => {
  const r = resolveMatches(board('list', [['t1', 'Photo'], ['t2', 'Caption']]), board('detail', [['d1', 'Photo'], ['d2', 'Body']]));
  expect(r.pairs).toEqual([['t1', 'd1']]);
  expect(r.unmatchedFrom).toEqual(['t2']);
  expect(r.unmatchedTo).toEqual(['d2']);
});

it('prefers stable ids, warns on repeated labels and honors a manual remap', () => {
  const from = board('a', [['same', 'X'], ['l1', 'Label'], ['l2', 'Label']]);
  const to = board('b', [['same', 'Y'], ['k1', 'Label'], ['k2', 'Label']]);
  const auto = resolveMatches(from, to);
  expect(auto.pairs).toEqual([['same', 'same']]);
  expect(auto.warnings[0]).toMatch(/4 layers are named Label/);
  const manual = resolveMatches(from, to, { l1: 'k2', l2: 'k1' });
  expect(manual.pairs).toEqual([['l1', 'k2'], ['l2', 'k1'], ['same', 'same']]);
  expect(manual.warnings).toEqual([]);
});

it('rejects a duplicate manual target and a deleted layer', () => {
  const r = resolveMatches(board('a', [['x', 'A'], ['y', 'B']]), board('b', [['z', 'C']]), { x: 'z', y: 'z', gone: 'z' });
  expect(r.pairs).toEqual([['x', 'z']]);
  expect(r.warnings).toHaveLength(2);
  expect(r.unmatchedFrom).toEqual(['y']);
});
