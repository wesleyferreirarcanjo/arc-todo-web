import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Goal, GoalLink } from '../../lib/api/goals';
import { GoalChip } from './GoalChip';
import { DesignPiece } from './DesignPiece';
import { LinksPiece } from './LinksPiece';

const fake = vi.hoisted(() => ({
  request: vi.fn(async (_path: string, _options?: unknown): Promise<unknown> => ({ items: [] })),
}));

vi.mock('../../lib/api/client', () => ({ apiRequest: fake.request }));

beforeAll(() => {
  HTMLElement.prototype.showPopover ??= () => {};
  HTMLElement.prototype.hidePopover ??= () => {};
});
beforeEach(() => {
  fake.request.mockReset();
  fake.request.mockResolvedValue({ items: [] });
});
afterEach(cleanup);

const change = vi.fn(async (call: () => Promise<unknown>) => {
  await call();
  return true;
});

const piece = (links: GoalLink[]) =>
  render(
    <MemoryRouter>
      <LinksPiece goal={{ id: 'g', projectId: 'p', links } as Goal} orgId="o" change={change} />
    </MemoryRouter>,
  );

const workflow: GoalLink = { kind: 'workflow', refId: 'w', label: 'Sign in', url: '/x?workflow=w', result: 'failed' };

it('shows only "Add a link" without links', () => {
  piece([]);
  expect(screen.queryByText('Links')).toBeNull();
  expect(screen.queryByRole('list')).toBeNull();
  expect(screen.getByRole('button', { name: 'Add a link' })).toBeTruthy();
});

it('says the last result of a workflow in words', () => {
  piece([workflow, { ...workflow, refId: 'n', label: 'Pay', result: undefined }]);
  expect(screen.getByRole('link', { name: /Sign in.*Failed/ }).getAttribute('href')).toBe('/x?workflow=w');
  expect(screen.getByRole('link', { name: /Pay.*Not run/ })).toBeTruthy();
});

it('removes a link at once and can put it back', async () => {
  piece([workflow]);
  fireEvent.click(screen.getByRole('button', { name: 'Remove link to Sign in' }));
  const undo = await screen.findByRole('button', { name: 'Undo', hidden: true });
  expect(fake.request).toHaveBeenLastCalledWith(
    '/organizations/o/projects/p/goals/g/links?kind=workflow&ref_id=w',
    { method: 'DELETE' },
  );
  fireEvent.click(undo);
  expect(fake.request).toHaveBeenLastCalledWith('/organizations/o/projects/p/goals/g/links', {
    method: 'POST',
    body: { kind: 'workflow', refId: 'w' },
  });
});

const home: GoalLink = { kind: 'design', refId: 'd', label: 'Home', url: '/d' };
const designs = (links: GoalLink[]) =>
  render(
    <MemoryRouter>
      <DesignPiece goal={{ id: 'g', projectId: 'p', links } as Goal} orgId="o" change={change} />
    </MemoryRouter>,
  );

it('leaves design pages to their own part', () => {
  piece([home]);
  expect(screen.queryByText('Home')).toBeNull();
});

it('draws the design of a goal with a link to open it', async () => {
  fake.request.mockImplementation(async (path) => {
    if (path.endsWith('/design/pages')) return [{ id: 'd', name: 'Home' }];
    if (path.includes('/outline')) return { nodes: [{ id: 'b', name: 'Desktop', type: 'board', box: [0, 0, 1280, 800] }] };
    return { image_base64: 'AAAA' };
  });
  designs([workflow, home]);
  const image = await screen.findByRole('img', { name: 'Home: Desktop' });
  expect(image.getAttribute('src')).toBe('data:image/png;base64,AAAA');
  expect(screen.getByRole('link', { name: /Open in Design/ }).getAttribute('href')).toBe(
    '/organizations/o/projects/p/design?page=d&board=b',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Remove link to Home' }));
  expect(fake.request).toHaveBeenLastCalledWith('/organizations/o/projects/p/goals/g/links?kind=design&ref_id=d', {
    method: 'DELETE',
  });
});

it('shows no design part for a goal without one', () => {
  designs([workflow]);
  expect(screen.queryByText('Design')).toBeNull();
});

const chip = () =>
  render(
    <MemoryRouter>
      <GoalChip orgId="o" projectId="p" kind="diagram" refId="r" />
    </MemoryRouter>,
  );

it('names the goal of a page and opens its window', async () => {
  fake.request.mockResolvedValue({ items: [{ id: 'g', displayId: '#arc-12', title: 'Ship it' }] });
  chip();
  const link = await screen.findByRole('link', { name: '#arc-12 Ship it' });
  expect(link.getAttribute('href')).toBe('/goals?goal=arc-12');
  expect(fake.request).toHaveBeenCalledWith('/organizations/o/projects/p/links?kind=diagram&ref_id=r');
});

it('counts several goals', async () => {
  fake.request.mockResolvedValue({
    items: [1, 2, 3].map((n) => ({ id: `g${n}`, displayId: `#arc-${n}`, title: 'T' })),
  });
  chip();
  expect(await screen.findByRole('button', { name: '3 goals' })).toBeTruthy();
});
