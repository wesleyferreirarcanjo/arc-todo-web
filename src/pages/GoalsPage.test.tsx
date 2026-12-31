import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalsLive } from '../hooks/useGoalsLive';
import { fetchGoalsSummary } from '../lib/api/goals';
import { GoalsPage } from './GoalsPage';

const live = vi.hoisted(() => ({
  value: { goals: new Map(), runs: [], needs: 0, connected: true, projects: new Map() } as GoalsLive,
}));
vi.mock('../hooks/useGoalsLive', () => ({ useGoalsLive: () => live.value }));
vi.mock('../lib/api/goals', () => ({ fetchGoalsSummary: vi.fn(), fetchGoals: vi.fn() }));

const summary = vi.mocked(fetchGoalsSummary);
const open = (path = '/goals') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <GoalsPage />
    </MemoryRouter>,
  );

beforeEach(() => summary.mockReset());
afterEach(cleanup);

describe('GoalsPage', () => {
  it('shows loading, then an error that Retry reads again', async () => {
    summary.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([]);
    vi.spyOn(console, 'error').mockImplementationOnce(() => undefined);
    open();
    expect(screen.getByRole('status')).toHaveTextContent('Loading goals...');
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No projects yet')).toBeInTheDocument();
    expect(summary).toHaveBeenCalledTimes(2);
  });

  it('points to Organizations when there is no project', async () => {
    summary.mockResolvedValue([]);
    open();
    expect(await screen.findByRole('button', { name: 'Organizations' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New' })).not.toBeInTheDocument();
  });
});
