import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Goal, GoalLink } from '../../lib/api/goals';
import { GoalChip } from './GoalChip';
import { LinksPiece } from './LinksPiece';

const fake = vi.hoisted(() => ({
  request: vi.fn(async (_path: string, _options?: unknown): Promise<unknown> => ({ items: [] })),
  admin: true,
}));

vi.mock('../../lib/api/client', () => ({ apiRequest: fake.request }));
vi.mock('../../context/AuthContext', () => ({ useIsAdmin: () => fake.admin }));

beforeAll(() => {
  HTMLElement.prototype.showPopover ??= () => {};
  HTMLElement.prototype.hidePopover ??= () => {};
});
beforeEach(() => {
  fake.admin = true;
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

it('cannot remove a design page from here', () => {
  piece([{ kind: 'design', refId: 'd', label: 'Home', url: '/d' }]);
  expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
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

it('is not shown to someone who cannot open goals', () => {
  fake.admin = false;
  chip();
  expect(fake.request).not.toHaveBeenCalled();
});
