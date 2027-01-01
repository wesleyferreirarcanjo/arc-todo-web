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
    ['the jobs done', { jobs: { done: 1, total: 2 } }, '1/2'],
  ])('shows %s', (_name, over, text) => {
    show(over);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('shows the agent and its step on a running card', () => {
    live.value.projects = new Map([['p1', { projectId: 'p1', organizationId: 'o1', name: 'P', acronym: 'P', color: null }]]);
    live.value.runs = [{ id: 'r', task_id: 'g1', agent_name: 'Claude 1', step: 'Turning it on', pending: 0 } as AgentRun];
    show({ stage: 'running' });
    expect(screen.getByRole('button', { name: 'Claude 1 is working on #pos-1' })).toBeInTheDocument();
    expect(screen.getByText('Turning it on')).toBeInTheDocument();
  });

  it('opens the discussion page from the card, until the goal is done', () => {
    show({ stage: 'discuss', discussionId: 'd1' });
    fireEvent.click(screen.getByRole('button', { name: 'Open the discussion of #pos-1' }));
    expect(screen.getByRole('status')).toHaveTextContent('/discuss/d1');
    cleanup();
    show({ stage: 'done', discussionId: 'd1' });
    expect(screen.queryByRole('button', { name: /discussion/ })).toBeNull();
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
