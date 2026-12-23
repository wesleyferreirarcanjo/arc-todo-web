import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SystemMap } from './SystemMap';
import { phase } from './Branch';

afterEach(cleanup);

const groups = [
  { workflowId: 'buy', revision: 2, title: 'Buy a print', module: 'Checkout', entryId: 'Checkout bag' },
  { workflowId: 'look', revision: 1, title: 'Look around', module: 'Catalog', entryId: 'Catalog page' },
];
const state = (title: string, members: Record<string, string[]>) => ({
  id: title, screenId: title, title, coverage: 'untested' as const,
  members: Object.entries(members).map(([workflowId, stepIds]) => ({ workflowId, screenId: title, stepIds })),
});
const map = {
  groups,
  states: [state('Catalog page', { look: ['l1'], buy: ['b0'] }), state('Checkout bag', { buy: ['b1'] }), state('Checkout payment', { buy: ['b2'] })],
  edges: [{ from: 'Checkout bag', to: 'Checkout payment', label: 'success', count: 0, authored: true, workflowIds: ['buy'] }],
};
const props = { projectId: 'p', look: 'areas' as const, onLook: () => {}, map, summaries: new Map(), mobile: false, onShowAll: () => {}, onOpen: () => {} };
const card = (title: string) => screen.getByText(title, { selector: '.wm-card strong' }).closest('button')!;

it('settles the mini player dots and holds them still for reduced motion', () => {
  expect([0, 750, 1500].map(t => phase(t, false))).toEqual([0, .5, 0]);
  expect(phase(750, true)).toBe(0);
});

it('opens the workflow that owns the area when a shared screen is picked', () => {
  const onOpen = vi.fn();
  render(<SystemMap {...props} onOpen={onOpen} />);
  fireEvent.click(card('Catalog page'));
  expect(onOpen).toHaveBeenCalledWith('look', 1, 'l1');
});

it('highlights the selected path and mutes the rest', () => {
  render(<SystemMap {...props} selected="buy" step="b2" />);
  expect(card('Checkout payment')).toHaveAttribute('aria-current', 'step');
  expect(card('Checkout bag').dataset).toMatchObject({ path: 'true', muted: 'false' });
  expect(screen.queryByRole('searchbox')).toBeNull();
});

it('shows where a run is and mutes screens it did not reach', () => {
  render(<SystemMap {...props} selected="buy" activeState="Checkout bag" reached={new Set(['Checkout bag'])} />);
  expect(card('Checkout bag')).toHaveTextContent('Running');
  expect(card('Checkout payment')).toHaveTextContent('Not in this run');
  expect(card('Checkout payment').dataset.muted).toBe('true');
});

it('finds workflows by name and filters by latest result', () => {
  const summaries = new Map([['buy', { workflowId: 'buy', revisionId: '', revision: 2, publishedRevision: null, name: 'Buy a print', module: 'Checkout', lastResult: 'passed' as const }]]);
  const onOpen = vi.fn();
  render(<SystemMap {...props} summaries={summaries} onOpen={onOpen} />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'buy' } });
  fireEvent.click(within(screen.getByRole('list', { name: 'Matching workflows' })).getByRole('button'));
  expect(onOpen).toHaveBeenCalledWith('buy', 2);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('combobox', { name: 'Result' }));
  fireEvent.click(screen.getByRole('option', { name: 'Passed', hidden: true }));
  expect(card('Checkout bag').dataset.muted).toBe('false');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nothing' } });
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(card('Catalog page')).toBeInTheDocument();
});

it('collapses an area and zooms with buttons and keys', () => {
  render(<SystemMap {...props} />);
  const head = screen.getByRole('button', { name: /^Checkout/, expanded: true });
  expect(head).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(head);
  expect(screen.queryByText('Checkout bag')).toBeNull();
  const view = screen.getByRole('region', { name: 'Map' });
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  expect(view.dataset.zoom).toBe('1.25');
  fireEvent.keyDown(view, { key: '-' });
  expect(view.dataset.zoom).toBe('1');
});

it('keeps areas closed on phones unless a run needs attention', () => {
  const summaries = new Map([['buy', { workflowId: 'buy', revisionId: '', revision: 2, publishedRevision: null, name: 'Buy a print', module: 'Checkout', lastResult: 'blocked' as const }]]);
  render(<SystemMap {...props} mobile summaries={summaries} />);
  expect(card('Checkout bag')).toHaveTextContent('Stopped here');
  expect(screen.getByRole('button', { name: /^Catalog/ })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('group', { name: 'Map zoom' })).toBeNull();
});

it('shows page pictures as one path for the selected workflow', () => {
  const onLook = vi.fn(), onOpen = vi.fn();
  const pictured = { ...map, states: map.states.map(s => s.id === 'Checkout bag' ? { ...s, thumbnailUrl: '/bag.png' } : s) };
  const { container, rerender } = render(<SystemMap {...props} map={pictured} look="pages" onLook={onLook} onOpen={onOpen} />);
  const page = (title: string) => screen.getByText(title, { selector: '.wm-page strong' }).closest('button')!;
  expect(page('Checkout bag').querySelector('img')).toHaveAttribute('src', '/bag.png');
  expect(page('Catalog page').querySelector('img')).toBeNull();
  expect(container.querySelectorAll('.wm-page-path g')).toHaveLength(1);
  fireEvent.click(page('Checkout payment'));
  expect(onOpen).toHaveBeenCalledWith('buy', 2, 'b2');
  fireEvent.click(screen.getByRole('radio', { name: 'Areas' }));
  expect(onLook).toHaveBeenCalledWith('areas');

  rerender(<SystemMap {...props} look="pages" selected="look" step="l1" />);
  expect(container.querySelectorAll('.wm-page')).toHaveLength(1);
  expect(page('Catalog page')).toHaveAttribute('aria-current', 'step');
});
