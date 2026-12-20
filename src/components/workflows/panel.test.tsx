import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from '../../lib/api/client';
import { panelFor } from '../../pages/ProjectWorkflowsPage';
import { ListPanel } from './Panel';

vi.mock('../../lib/api/client', async (original) => ({
  ...(await original<object>()),
  apiRequest: vi.fn(),
}));
afterEach(cleanup);

it('maps every saved view to one panel state', () => {
  expect(panelFor('map', null)).toBe('list');
  expect(panelFor('library', 'w1')).toBe('list');
  expect(panelFor('map', 'w1')).toBe('path');
  expect(panelFor('workflow', 'w1')).toBe('path');
  expect(panelFor('impact', 'w1')).toBe('path');
  expect(panelFor('live', 'w1')).toBe('run');
  expect(panelFor('findings', null)).toBe('failure');
  expect(panelFor('offline', 'w1')).toBe('offline');
  expect(panelFor('unknown', null)).toBe('list');
});

it('lists failing workflows first and opens the one picked', async () => {
  vi.mocked(apiRequest).mockResolvedValue({
    summaries: [
      { workflowId: 'browse', revision: 2, name: 'Browse catalog', module: 'Shop', lastResult: 'passed' },
      { workflowId: 'guest', revision: 4, name: 'Guest checkout', module: 'Checkout', lastResult: 'failed' },
    ],
    moduleCounts: [],
    nextCursor: null,
  });
  const selectWorkflow = vi.fn();
  const actions = { onRun: vi.fn(), onOffline: vi.fn(), onOpenRun: vi.fn() };
  const { rerender } = render(<MemoryRouter><ListPanel {...actions} projectId="forma" selectWorkflow={selectWorkflow} /></MemoryRouter>);
  const attention = (await screen.findByRole('heading', { name: /Needs attention/ })).closest('section')!;
  const guest = within(attention).getByRole('button', { name: /Guest checkout/ });
  expect(guest.textContent).toContain('Failed');
  const passing = screen.getByRole('heading', { name: /Passing/ }).closest('section')!;
  expect(within(passing).getByRole('button', { name: /Browse catalog/ })).toBeTruthy();
  await userEvent.click(guest);
  expect(selectWorkflow).toHaveBeenCalledWith('guest', 4);
  const group = { workflowId: 'guest', title: 'Guest checkout', revision: 4, module: 'Checkout', entryId: 'bag' };
  rerender(<MemoryRouter><ListPanel {...actions} projectId="forma" selectWorkflow={selectWorkflow} selectedId="guest" group={group} /></MemoryRouter>);
  await userEvent.click(screen.getByRole('button', { name: 'Run workflow' }));
  expect(actions.onRun).toHaveBeenCalledOnce();
  expect(screen.getByRole('button', { name: 'Run offline' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /Browse catalog/ }));
  expect(selectWorkflow).toHaveBeenLastCalledWith('browse', 2);
});
