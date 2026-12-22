import type { MapCard, MapLink } from './areas';

export interface PageSpot { card: MapCard; col: number; row: number }
export interface PageLink { from: PageSpot; to: PageSpot; wraps: boolean }

/**
 * Places page pictures as a branching path: each screen sits level with the middle of what follows it.
 * A path longer than the canvas continues on a new line instead of running off the side.
 * ponytail: a page is drawn under its first parent only, so return links and second routes have no line.
 */
export function layoutPages(cards: MapCard[], links: MapLink[], columns: number) {
  const byId = new Map(cards.map(c => [c.id, c]));
  const inside = links.filter(l => l.from !== l.to && byId.has(l.from) && byId.has(l.to));
  const has = new Set(inside.map(l => l.from + '>' + l.to));
  const spots = new Map<string, PageSpot>();
  const lines: PageLink[] = [];
  const queue: { id: string; from: PageSpot }[] = [];
  const taken = new Set<string>();
  let next = 0;

  function place(id: string, col: number): PageSpot {
    const spot = { card: byId.get(id)!, col, row: 0 };
    taken.add(id);
    spots.set(id, spot);
    const children: PageSpot[] = [];
    // The path that goes on comes first, forms that lead straight back below it.
    const follow = inside.filter(l => l.from === id)
      .sort((a, b) => +has.has(a.to + '>' + id) - +has.has(b.to + '>' + id));
    for (const { to } of follow) {
      if (taken.has(to)) continue;
      if (col + 1 >= columns) {
        taken.add(to);
        queue.push({ id: to, from: spot });
        continue;
      }
      const child = place(to, col + 1);
      children.push(child);
      lines.push({ from: spot, to: child, wraps: false });
    }
    spot.row = children.length ? (children[0].row + children[children.length - 1].row) / 2 : next++;
    return spot;
  }

  const targets = new Set(inside.filter(l => !has.has(l.to + '>' + l.from)).map(l => l.to));
  const linked = new Set(inside.flatMap(l => [l.from, l.to]));
  const roots = [...cards.filter(c => linked.has(c.id) && !targets.has(c.id)), ...cards.filter(c => linked.has(c.id))];
  for (const { id } of roots) {
    if (!taken.has(id)) place(id, 0);
    for (let item = queue.shift(); item; item = queue.shift())
      lines.push({ from: item.from, to: place(item.id, 0), wraps: true });
  }
  // Pages with no path share rows instead of taking one each.
  cards.filter(c => !taken.has(c.id)).forEach((card, i) =>
    spots.set(card.id, { card, col: i % columns, row: next + Math.floor(i / columns) }));

  // Tab order follows the picture: line by line, left to right.
  const placed = [...spots.values()].sort((a, b) => a.row - b.row || a.col - b.col);
  return {
    placed, lines,
    columns: Math.max(1, ...placed.map(p => p.col + 1)),
    rows: Math.max(0, ...placed.map(p => p.row + 1)),
  };
}

export type SketchKind = 'board' | 'cards' | 'chart' | 'list' | 'form' | 'dialog' | 'detail' | 'settings' | 'error';

/** The simple drawing that stands in for a page with no recorded picture. */
export function sketchKind(title: string): SketchKind {
  const text = title.toLowerCase();
  if (/failure|error|http \d|unknown|refuse/.test(text)) return 'error';
  if (/dialog|sign-in|login/.test(text)) return 'dialog';
  if (/\bform\b|\bnew\b|\badd\b/.test(text)) return 'form';
  if (/settings|testing/.test(text)) return 'settings';
  if (/board|filters/.test(text)) return 'board';
  if (/analytics|metrics|cloud servers/.test(text)) return 'chart';
  if (/\bhub\b|organizations list|download/.test(text)) return 'cards';
  if (/editor|preview|name session|mode/.test(text)) return 'detail';
  return 'list';
}
