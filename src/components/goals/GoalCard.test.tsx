import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GoalsLive } from '../../hooks/useGoalsLive';
import type { AgentRun } from '../../lib/api/agentRuns';
import type { GoalCard as Goal } from '../../lib/api/goals';
import { GoalCard } from './GoalCard';

const live = vi.hoisted(() => ({
  value: { goals: new Map(), runs: [], needs: 0, connected: true, projects: new Map() } as GoalsLive,
}));
vi.mock('../../hooks/useGoalsLive', () => ({ useGoalsLive: () => live.value }));

const goal = (over: Partial<Goal>): Goal => ({
  id: 'g1',
  displayId: '#pos-1',
  title: 'Repeat a post',
  kind: 'goal',
  projectId: 'p1',
  systemId: null,
  featureId: null,
  stage: 'backlog',
  place: 'next',
  size: null,
  position: null,
  addedBy: 'person',
  suggestion: null,
  stopped: false,
  need: null,
  jobs: { done: 0, total: 0 },
  lines: { done: 0, total: 0 },
  waitsFor: [],
  canStart: false,
  ...over,
});

const Address = () => <output>{useLocation().pathname}</output>;
const show = (over: Partial<Goal>, onOpen = vi.fn()) =>
  render(
    <MemoryRouter>
      <GoalCard goal={goal(over)} where={null} color="#f00" onPick={vi.fn()} onOpen={onOpen} />
      <Address />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  live.value.runs = [];
  live.value.projects = new Map();
});

describe('GoalCard', () => {
  it.each<[string, Partial<Goal>, string]>([
    ['the size in the backlog', { size: 'large' }, 'Large'],
    ['ready to start', { stage: 'ready' }, 'Ready to start'],
    ['what it waits for', { stage: 'ready', waitsFor: ['#pos-24'] }, 'Waits for #pos-24'],
    ['the proof when done', { stage: 'done', lines: { done: 4, total: 4 } }, '4 of 4 proved'],
    ['a stop', { stage: 'running', stopped: true }, 'Stopped'],
    ['a decision', { stage: 'running', need: { id: 'n', kind: 'decide', question: 'q' } }, 'Needs your decision'],
    ['an approval', { stage: 'running', need: { id: 'n', kind: 'approve', question: 'q' } }, 'Needs your OK'],
    ['a bug found by the AI', { kind: 'bug', foundBy: 'ai' }, 'Bug by AI'],
    ['a bug found by the person', { kind: 'bug', foundBy: 'person' }, 'Bug by you'],
    ['the kind', { kind: 'feature' }, 'New feature'],
    ['the steps done', { jobs: { done: 2, total: 6 } }, '2 of 6 steps'],
    ['a single step', { jobs: { done: 0, total: 1 } }, '0 of 1 step'],
  ])('shows %s', (_name, over, text) => {
    show(over);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it.each(['goal', 'spike'])('shows no kind mark for %s', (kind) => {
    const { container } = show({ kind: kind as Goal['kind'] });
    expect(container.querySelector('.goal-card-kind, .goal-card-bug')).toBeNull();
  });

  it('shows who works, then no news, then that nobody does', () => {
    live.value.projects = new Map([['p1', { projectId: 'p1', organizationId: 'o1', name: 'P', acronym: 'P', color: null }]]);
    const heard = (ms: number, job_id: string | null = 'j') => {
      const run = { id: 'r', task_id: 'g1', agent_name: 'claude-code (two)', job_id, pending: 0 } as AgentRun;
      live.value.runs = [run];
      live.value.seenAt = new Map([['r', Date.now() - ms]]);
    };
    heard(25_000);
    show({ stage: 'running' });
    expect(screen.getByRole('button', { name: 'Agents on #pos-1: Claude (two) · working' })).toBeInTheDocument();
    cleanup();
    heard(4 * 60_000);
    show({ stage: 'running' });
    expect(screen.getByRole('button', { name: 'Agents on #pos-1: Claude (two) · no news for 4 min' })).toBeInTheDocument();
    cleanup();
    // It only read the goal.
    heard(0, null);
    show({ stage: 'running', work: { steps: null, heardAt: '2027-01-01T10:00:00Z' } });
    expect(screen.getByText('Nobody is working on this')).toBeInTheDocument();
    expect(screen.getByText(/^Last news /)).toBeInTheDocument();
    cleanup();
    show({ stage: 'running', reason: 'Waiting for a second check' });
    expect(screen.queryByText('Nobody is working on this')).toBeNull();
    cleanup();
    live.value.connected = false;
    show({ stage: 'running' });
    expect(screen.queryByText('Nobody is working on this')).toBeNull();
    live.value.connected = true;
  });

  const team = (overs: (Partial<AgentRun> & { silent?: number })[]) => {
    live.value.projects = new Map([['p1', { projectId: 'p1', organizationId: 'o1', name: 'P', acronym: 'P', color: null }]]);
    live.value.runs = overs.map(({ silent: _silent, ...over }, i) =>
      ({ id: `r${i}`, task_id: 'g1', agent_name: 'claude-code', job_title: `A${i}`, job_id: `j${i}`, pending: 0, signal: true, is_mine: true, ...over }) as AgentRun);
    live.value.seenAt = new Map(overs.map((over, i) => [`r${i}`, Date.now() - (over.silent ?? 10_000)]));
  };
  const six = (...overs: (Partial<AgentRun> & { silent?: number })[]) => Array.from({ length: 6 }, (_, i) => overs[i] ?? {});
  const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { timeStyle: 'short' }).replace(/\s/g, '\u00a0');
  const line = () => screen.getByRole('button', { name: /^Agents on/ });
  const says = () => [...line().querySelectorAll('.goal-agent-row')].map((row) => row.textContent);
  const running = { stage: 'running' as const, jobs: { done: 1, total: 7 } };

  it('counts six working agents in one line, and lists them all on a press', () => {
    team(six());
    show(running);
    expect(says()).toEqual(['6 working · 1 finished']);
    expect(line()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(line());
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual(
      [0, 1, 2, 3, 4, 5].map((i) => `A${i}working`),
    );
  });

  it('gives one stopped among six its own line', () => {
    const at = Date.now() - 60_000;
    team(six({ end_kind: 'ended', ended_at: new Date(at).toISOString() }));
    show(running);
    expect(says()).toEqual(['5 working · 1 finished', `A0 · stopped ${time(at)}`]);
    fireEvent.click(line());
    fireEvent.click(screen.getByRole('button', { name: /^A0/ }));
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
    expect(screen.queryByLabelText('Tell it something')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to all agents' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^A0/ }));
  });

  it('says that contact was lost after 3 minutes of silence, and that one is stopping', () => {
    team(six({ silent: 4 * 60_000 }, { stopping: true }));
    const heard = live.value.seenAt!.get('r0')!;
    show(running);
    expect(says()).toEqual(['4 working · 1 finished', `A0 · lost contact ${time(heard)}`, 'A1 · stopping']);
  });

  it('keeps the others on a goal where one agent was stopped, until all have heard it', () => {
    const at = Date.now() - 60_000;
    const heard = { stopped: true, last_delivered_at: new Date(at).toISOString() };
    team(six(heard, ...Array.from({ length: 5 }, () => ({ stopped: false }))));
    show({ ...running, stopped: true });
    expect(says()).toEqual(['5 working · 1 finished', `A0 · stopped ${time(at)}`]);
    cleanup();
    team([heard, heard]);
    show({ ...running, stopped: true });
    expect(screen.queryByRole('button', { name: /^Agents on/ })).toBeNull();
    expect(screen.getByText('Stopped')).toBeInTheDocument();
  });

  it('says no news for an agent that sends no signs', () => {
    team(six({ signal: false, silent: 4 * 60_000 }));
    show(running);
    expect(says()).toEqual(['5 working · 1 finished', 'A0 · no news for 4 min']);
  });

  it('shows at most three agents that do not work, and how many more there are', () => {
    team(six(...Array.from({ length: 5 }, (_, i) => ({ signal: false, silent: (9 - i) * 60_000 }))));
    show({ stage: 'running' });
    expect(says()).toEqual(['1 working', 'A0 · no news for 9 min', 'A1 · no news for 8 min', 'A2 · no news for 7 min', '2 more']);
  });

  it('shows a single agent by its name, with its step in the list', () => {
    team([{ step: 'Writing' }]);
    show(running);
    expect(says()).toEqual(['A0 · working']);
    fireEvent.click(line());
    expect(screen.getByRole('listitem')).toHaveTextContent('A0Writingworking');
  });

  it('counts the finished steps of the module, also while one runs', () => {
    show({ stage: 'running', jobs: { done: 1, total: 3 }, work: { steps: { done: 2, total: 4 }, heardAt: null } });
    expect(screen.getByText('1 of 3 steps')).toBeInTheDocument();
    // The small parts inside the step at work are not counted on the card.
    expect(screen.queryByText(/2\/4|2 of 4/)).toBeNull();
  });

  it('opens the discussion page from the card, until the goal is done', () => {
    show({ stage: 'discuss', discussionId: 'd1' });
    fireEvent.click(screen.getByRole('button', { name: 'Open the discussion of #pos-1' }));
    expect(screen.getByRole('status')).toHaveTextContent('/discuss/d1');
    cleanup();
    show({ stage: 'done', discussionId: 'd1' });
    expect(screen.queryByRole('button', { name: /discussion/ })).toBeNull();
  });

  it('says whether the questions of its discussion are answered', () => {
    show({ stage: 'discuss', discussionId: 'd1', toAnswer: 2 });
    expect(screen.getByText('2 to answer')).toBeInTheDocument();
    cleanup();
    show({ stage: 'ready', discussionId: 'd1', toAnswer: 0 });
    expect(screen.getByText('Answered')).toBeInTheDocument();
    cleanup();
    // A page that asks nothing, an API that does not say it, and a goal that is done.
    show({ stage: 'discuss', discussionId: 'd1' });
    show({ stage: 'done', discussionId: 'd1', toAnswer: 0 });
    expect(screen.queryByText(/nswer/)).toBeNull();
  });

  it('opens the design page from the card, until the goal is done', () => {
    const design = { url: '/organizations/o/projects/p/design?page=d', toReview: true };
    show({ stage: 'discuss', design });
    fireEvent.click(screen.getByRole('button', { name: 'Review the design of #pos-1' }));
    expect(screen.getByRole('status')).toHaveTextContent('/organizations/o/projects/p/design');
    cleanup();
    show({ stage: 'running', design: { ...design, toReview: false } });
    expect(screen.getByRole('button', { name: 'Open the design of #pos-1' })).toHaveTextContent('Design');
    cleanup();
    show({ stage: 'done', design });
    expect(screen.queryByRole('button', { name: /design/ })).toBeNull();
  });

  it('opens the goal for a review only when the person is asked', () => {
    const onOpen = vi.fn();
    show({ stage: 'running', need: { id: 'n', kind: 'approve', question: 'q' } }, onOpen);
    fireEvent.click(screen.getByRole('button', { name: 'Review #pos-1' }));
    expect(onOpen).toHaveBeenCalledOnce();
    cleanup();
    show({ stage: 'running' });
    expect(screen.queryByRole('button', { name: /Review/ })).toBeNull();
  });

  it('offers the box only on a ready card that does not need the person', () => {
    show({ stage: 'ready' });
    expect(screen.getByRole('checkbox', { name: 'Pick Repeat a post to start' })).toBeInTheDocument();
    cleanup();
    show({ stage: 'ready', need: { id: 'n', kind: 'decide', question: 'q' } });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
