import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalsLive } from '../hooks/useGoalsLive';
import { fetchGoalsSummary, type GoalCard, type GoalProjectSummary } from '../lib/api/goals';
import { GoalsPage } from './GoalsPage';

const live = vi.hoisted(() => ({
  value: { goals: new Map(), runs: [], needs: 0, connected: true, projects: new Map() } as GoalsLive,
}));
vi.mock('../hooks/useGoalsLive', () => ({ useGoalsLive: () => live.value }));
vi.mock('../lib/api/goals', () => ({ fetchGoalsSummary: vi.fn(), fetchGoals: vi.fn(async () => ({ items: [], next: null })), fetchGoalSystems: vi.fn(async () => []) }));
vi.mock('../context/WorkspaceContext', () => ({
  useWorkspace: () => ({ organizations: [{ id: 'o', name: 'personal' }] }),
}));
const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('framer-motion', async (original) => ({
  ...(await original<typeof import('framer-motion')>()),
  useReducedMotion: () => motion.reduced,
}));

const summary = vi.mocked(fetchGoalsSummary);

const goal = (id: string, over: Partial<GoalCard> = {}) =>
  ({ id, displayId: `#pos-${id}`, projectId: 'p', title: id, stage: 'running', kind: 'goal', need: null, place: null, canStart: false, stopped: false, ...over }) as GoalCard;
const asking = goal('7', { need: { id: 'n', kind: 'decide', question: 'What should change?' } });
const project = (over: Partial<GoalProjectSummary>): GoalProjectSummary => ({
  projectId: 'p', organizationId: 'o', name: 'Post Infinito', acronym: 'pos', color: null, blocks: [], needs: [], ready: 0, ...over,
});
const rows = [
  project({ projectId: 'q', name: 'CMS', acronym: 'cms', blocks: [{ id: 'c1', stage: 'backlog', need: null, kind: 'goal' }] }),
  project({
    needs: [asking],
    blocks: [
      { id: '7', stage: 'running', need: 'decide', kind: 'goal' },
      { id: '8', stage: 'running', need: null, kind: 'goal' },
      { id: '9', stage: 'running', need: null, kind: 'goal' },
    ],
  }),
];

/** A run on goal 8 that reports `step`. */
const report = (step: string) => {
  live.value = {
    ...live.value,
    goals: new Map([['8', goal('8')]]),
    runs: [{ id: 'r', agent_name: 'Claude 1', task_id: '8', job_id: 'j', step } as GoalsLive['runs'][number]],
  };
};

function Address() {
  return <span data-testid="address">{useLocation().search}</span>;
}

const open = (path = '/goals') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <GoalsPage />
      <Address />
    </MemoryRouter>,
  );

beforeEach(() => {
  summary.mockReset();
  motion.reduced = false;
  live.value = { goals: new Map(), runs: [], needs: 0, connected: true, projects: new Map() };
});
afterEach(cleanup);

describe('GoalsPage', () => {
  it('keeps the keyboard on the project: its heading on opening, its card or tile on return', async () => {
    summary.mockResolvedValue(rows);
    open();
    const user = userEvent.setup();
    for (const name of [/^Post Infinito\. /, /^CMS/]) {
      (await screen.findByRole('button', { name })).focus();
      await user.keyboard('{Enter}');
      expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
      screen.getByRole('button', { name: 'All projects' }).focus();
      await user.keyboard('{Enter}');
      expect(screen.getByRole('button', { name })).toHaveFocus();
    }
  });

  it('moves no focus for an address that already names a project', async () => {
    summary.mockResolvedValue(rows);
    open('/goals?project=pos');
    await screen.findByRole('button', { name: 'All projects' });
    // The first-visit guide may hold the focus; the heading does not take it.
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveFocus();
  });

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

  it('lists the projects, what needs the person first, and quiet ones as tiles', async () => {
    summary.mockResolvedValue(rows);
    open();
    expect(await screen.findByRole('button', { name: 'Needs you 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Post Infinito\. Backlog 0, .*Running 3/ })).toBeInTheDocument();
    expect(screen.getByText('1 for you')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Quiet projects' })).toHaveTextContent('CMS1 in the backlog');
    await userEvent.click(screen.getByRole('button', { name: 'Decide' }));
    expect(screen.getByTestId('address')).toHaveTextContent('?goal=pos-7');
    await userEvent.click(screen.getByRole('button', { name: /^CMS/ }));
    expect(screen.getByTestId('address')).toHaveTextContent('?project=cms');
  });

  it('passes a light over one block for each new step, never with reduced motion', async () => {
    summary.mockResolvedValue(rows);
    report('Reading');
    const view = open();
    await screen.findByText('Claude 1');
    const sweep = () => view.container.querySelectorAll('.goal-block-sweep');
    const first = sweep()[0];
    expect(sweep()).toHaveLength(1);
    expect(first.closest('[data-goal]')).toHaveAttribute('data-goal', '8');

    report('Saving');
    view.rerender(
      <MemoryRouter>
        <GoalsPage />
        <Address />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Saving')).toBeInTheDocument();
    expect(sweep()).toHaveLength(1);
    expect(sweep()[0]).not.toBe(first);
    expect(summary).toHaveBeenCalledTimes(1);

    cleanup();
    motion.reduced = true;
    const still = open();
    await screen.findByText('Claude 1');
    expect(still.container.querySelector('.goal-block-sweep')).toBeNull();
  });
});
