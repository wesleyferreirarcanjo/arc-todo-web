import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LayersPanel } from './LayersPanel';
import { createNode } from '../../lib/design/nodeDefaults';

const HEIGHT = 290; // 10 rows of 29px
const TOTAL = 5000;
// Topmost layer first: "Layer 0" is the last node of the doc.
const doc = {
  schema: 1 as const,
  nodes: Array.from({ length: TOTAL }, (_, i) => createNode('rect', { id: `n${TOTAL - 1 - i}`, name: `Layer ${TOTAL - 1 - i}` })),
};

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(HEIGHT);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(selection: string[] = []) {
  const onSelect = vi.fn();
  const props = { doc, readOnly: false, onSelect, onRename: vi.fn(), onToggle: vi.fn(), onReorder: vi.fn() };
  render(<LayersPanel {...props} selection={selection} />);
  return { onSelect, list: screen.getByRole('group', { name: 'Layer tree' }) };
}
const mounted = () => document.querySelectorAll('[data-layer-row]').length;
const layer = (n: number) => screen.queryByRole('button', { name: `Layer ${n}` });

it('mounts only the rows in view and swaps them on scroll', () => {
  const { onSelect, list } = setup(['n3000']);
  expect(mounted()).toBeLessThan(40);
  expect(layer(0)).toBeTruthy();
  expect(layer(3000)).toBeNull();

  list.scrollTop = 3000 * 29;
  fireEvent.scroll(list);
  expect(mounted()).toBeLessThan(40);
  expect(layer(0)).toBeNull();
  expect(layer(3000)?.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(layer(3001)!);
  expect(onSelect).toHaveBeenCalledWith(['n3001']);
});

it('moves focus with the arrow keys past the mounted rows', () => {
  setup();
  layer(0)!.focus();
  for (let i = 0; i < 60; i += 1) fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(layer(60));
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
  expect(document.activeElement).toBe(layer(59));
});

it('keeps the focused row mounted when it is scrolled out of view', () => {
  const { list } = setup();
  layer(2)!.focus();
  list.scrollTop = 3000 * 29;
  fireEvent.scroll(list);
  expect(document.activeElement).toBe(layer(2));
});
