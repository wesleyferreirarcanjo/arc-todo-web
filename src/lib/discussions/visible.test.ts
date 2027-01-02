import { describe, expect, it } from 'vitest';
import type { Answer, DiscussionBlock } from '../api/discussions';
import { acceptAll, activeOptions, resultOf, visibleBlocks } from './visible';

// The same page and cases as the API's demoFollowUps.
const two = [{ id: 'a', label: 'Send it', what: 'Late', recommended: true }, { id: 'b', label: 'Skip it' }];
const page: DiscussionBlock[] = [
  { id: 'f', kind: 'flow', nodes: [{ id: 'n1', label: 'A', when: { tell: ['me'] } }], edges: [] },
  { id: 'late', kind: 'choice', question: 'Late posts?', options: two },
  { id: 'how', kind: 'choice', question: 'How late?', when: { late: ['a'] }, options: [{ id: 'h', label: 'An hour' }] },
  {
    id: 'tell', kind: 'several', question: 'Tell who?', when: { how: ['h'] },
    options: [{ id: 'me', label: 'Me', recommended: true }, { id: 'team', label: 'Team', recommended: true }, { id: 'boss', label: 'Boss' }],
  },
  { id: 'posts', kind: 'amount', question: 'How many?', min: 0, max: 100, step: 1, suggested: 30 },
  { id: 'why', kind: 'note', title: 'Why late?', when: { tell: ['me'] } },
];

const answers = (values: Record<string, Answer['value']>) =>
  Object.fromEntries(Object.entries(values).map(([id, value]) => [id, { value }])) as Record<string, Answer>;
const seen = (given: Record<string, Answer>) => visibleBlocks(page, given).map((b) => b.id).join(' ');
const all = answers({ late: 'a', how: 'h', tell: ['team', 'me'], posts: 30, why: 'Rain' });

describe('visible blocks', () => {
  it('follows real answers only, through a chain', () => {
    expect(seen({})).toBe('f late posts');
    expect(seen(all)).toBe('f late how tell posts why');
    expect(seen({ ...all, late: { value: 'b' } })).toBe('f late posts');
  });

  it('brings a kept answer back, also a stale or unclear one', () => {
    const skipped = { ...all, late: { value: 'b' } };
    expect(seen({ ...skipped, late: { value: 'a', stale: true, unclear: true } })).toBe('f late how tell posts why');
  });

  it('ignores a value of another kind', () => {
    expect(seen(answers({ late: 3, how: 'h' }))).toBe('f late posts');
    expect(activeOptions(page, answers({ late: 3 })).late).toBe('a');
  });

  it('gives a several question all its picks, and none for "None of these"', () => {
    expect(activeOptions(page, {}).tell).toEqual(['me', 'team']);
    expect(activeOptions(page, answers({ tell: [] })).tell).toEqual([]);
    expect(activeOptions(visibleBlocks(page, {}), {}).tell).toBeUndefined();
  });

  it('accepts everything, following what appears', () => {
    const more = page.map((b) => (b.id === 'how' && b.kind === 'choice'
      ? { ...b, options: [{ id: 'h', label: 'An hour', recommended: true }] } : b));
    expect(acceptAll(more, {})).toEqual([
      { id: 'late', value: 'a' }, { id: 'how', value: 'h' }, { id: 'tell', value: ['me', 'team'] }, { id: 'posts', value: 30 },
    ]);
    expect(acceptAll(more, { late: { unclear: true } })).toEqual([{ id: 'posts', value: 30 }]);
  });

  it('works out a result to two decimals', () => {
    expect(resultOf(30, { per: 2 })).toBe(60);
    expect(resultOf(0.1, { per: 3 })).toBe(0.3);
    expect(resultOf(1.005, { per: 1 })).toBe(1.01);
    expect(resultOf(30, { per: 1, plus: 5 })).toBe(35);
    expect(Object.is(resultOf(0, { per: -1 }), 0)).toBe(true);
  });
});
