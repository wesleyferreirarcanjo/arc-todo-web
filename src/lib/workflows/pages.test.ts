import { expect, it } from 'vitest';
import { layoutPages, sketchKind } from './pages';

const cards = (ids: string) => ids.split('').map(id => ({ id, title: id, action: '', states: [], members: [] }));
const links = (...pairs: string[]) => pairs.map(([from, to]) => ({ from, to }));
const spots = (layout: ReturnType<typeof layoutPages>) =>
  Object.fromEntries(layout.placed.map(p => [p.card.id, [p.col, p.row]]));

it('centres a page on the pages that follow it', () => {
  const layout = layoutPages(cards('abcd'), links('ab', 'ac', 'bd'), 5);
  expect(spots(layout)).toEqual({ a: [0, .5], b: [1, 0], c: [1, 1], d: [2, 0] });
  expect(layout).toMatchObject({ columns: 3, rows: 2 });
});

it('continues a long path on a new line and ends on a loop', () => {
  const layout = layoutPages(cards('abcde'), links('ab', 'bc', 'cd', 'de', 'ea'), 2);
  expect(spots(layout)).toEqual({ a: [0, 0], b: [1, 0], c: [0, 1], d: [1, 1], e: [0, 2] });
  expect(layout.lines.filter(l => l.wraps).map(l => l.from.card.id + l.to.card.id)).toEqual(['bc', 'de']);
});

it('never puts two pages in one place and keeps loose pages below the paths', () => {
  const layout = layoutPages(cards('abcdefgh'), links('ab', 'ac', 'ad', 'be', 'cf'), 2);
  expect(layout.placed).toHaveLength(8);
  expect(new Set(layout.placed.map(p => p.col + '/' + p.row)).size).toBe(8);
  const { g, h } = spots(layout);
  expect(g[1]).toBe(h[1]);
  expect(g[1]).toBeGreaterThan(Math.max(...layout.lines.map(l => l.to.row)));
});

it('draws a stand-in that fits the page', () => {
  expect(['Diagrams hub', 'New diagram form', 'Task details dialog', 'HTTP 401 from the evidence lab', 'All tasks board'].map(sketchKind))
    .toEqual(['cards', 'form', 'dialog', 'error', 'board']);
});
