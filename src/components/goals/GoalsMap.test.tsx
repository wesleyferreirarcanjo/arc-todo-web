import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import type { AgentRun } from '../../lib/api/agentRuns';
import type { GoalCard, GoalProjectSummary, GoalSystem } from '../../lib/api/goals';
import { readRoute } from '../../lib/goals/route';
import { AgentsButton } from './AgentsButton';
import { findOnMap, GoalsMap } from './GoalsMap';

const fake = vi.hoisted(() => ({ goals: [] as unknown[], runs: [] as unknown[], quiet: [] as unknown[], groups: [] as unknown[] }));
const systems: Map<string, GoalSystem[]> = new Map([['p', [{ id: 's', name: 'Orders', parentId: null }, { id: 'f', name: 'Refunds', parentId: 's' }] as GoalSystem[]]]);
vi.mock('../../hooks/useBoardGoals', () => ({
  useBoardGoals: () => ({ goals: fake.goals, failed: false }),
  useGoalSystems: () => systems,
  loadBoardGoals: vi.fn(),
}));
vi.mock('../../hooks/useGoalsLive', () => ({
  useGoalsLive: () => ({
    goals: new Map((fake.goals as GoalCard[]).map((g) => [g.id, g])), runs: fake.runs, quiet: fake.quiet,
    projects: new Map([['p', { name: 'Example' }]]),
  }),
}));
vi.mock('../../lib/workflows/map', () => ({ readMap: async () => ({ groups: fake.groups }) }));
vi.mock('./PagesMap', () => ({ default: () => <p>Pictures of the pages</p> }));

const goal = (n: number, over: Partial<GoalCard> = {}) =>
  ({ id: `g${n}`, displayId: `#exa-${n}`, projectId: 'p', title: `Goal ${n}`, stage: 'ready', kind: 'goal', need: null, place: null, stopped: false, systemId: 's', featureId: null, waitsFor: [], ...over }) as unknown as GoalCard;
const project = { projectId: 'p', organizationId: 'o', name: 'Example', acronym: 'exa' } as GoalProjectSummary;
const openGoal = vi.fn();
const show = () =>
  render(<MemoryRouter><GoalsMap route={readRoute('?project=exa&view=map')} go={vi.fn()} projects={[project]} project={project} openGoal={openGoal} picked={[]} onStart={vi.fn()} /></MemoryRouter>);

afterEach(() => {
  cleanup();
  openGoal.mockReset();
  Object.assign(fake, { goals: [], runs: [], quiet: [], groups: [] });
});

it('shows systems and features, who works, what waits, and opens a goal', async () => {
  fake.goals = [
    goal(1, { stage: 'running' }), goal(2, { featureId: 'f', waitsFor: ['#exa-1'] }),
    goal(3, { stage: 'running', need: { id: 'n', kind: 'approve', question: 'Good?' } }), goal(4, { projectId: 'other' }),
  ];
  fake.runs = [{ id: 'r', agent_name: 'Claude', task_id: 'g1', step: 'Testing' } as AgentRun];
  show();
  expect(await screen.findByRole('heading', { name: 'Orders' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Refunds' })).toBeTruthy();
  expect(screen.getByText('Claude: Testing')).toBeTruthy();
  expect(screen.getByText('Waits for #exa-1')).toBeTruthy();
  expect(screen.queryByText('Goal 4')).toBeNull();
  const review = screen.getByRole('button', { name: /Goal 3/ });
  expect(within(review).getByText('Needs your review')).toBeTruthy();
  fireEvent.click(review);
  expect(openGoal).toHaveBeenCalledWith(fake.goals[2]);
});

it('shows a few goals first, all on request, and the one it was opened for', async () => {
  fake.goals = Array.from({ length: 12 }, (_, i) => goal(i + 1));
  show();
  await screen.findByText('Goal 1');
  expect(screen.queryByText('Goal 12')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Show 4 more' }));
  expect(screen.getByText('Goal 12')).toBeTruthy();
  cleanup();
  findOnMap('g12');
  show();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: /Goal 12/ }));
});

it('opens on the pages of the app when there are pictures', async () => {
  fake.goals = [goal(1)];
  fake.groups = [{}];
  show();
  expect(await screen.findByText('Pictures of the pages')).toBeTruthy();
  fireEvent.click(screen.getByText('Goals'));
  expect(await screen.findByText('Goal 1')).toBeTruthy();
});

it('lists every agent, on a goal or not, and since when it is quiet', () => {
  fake.goals = [goal(1)];
  fake.runs = [{ id: 'a', agent_name: 'Claude', task_id: 'g1', step: 'Testing' }, { id: 'b', agent_name: 'Codex', task_id: null, project_id: 'p' }];
  fake.quiet = [{ run: { id: 'c', agent_name: 'Cursor', task_id: null, project_id: 'p' }, seenAt: Date.now() - 4 * 60_000 }];
  const onProject = vi.fn();
  render(<AgentsButton onOpen={vi.fn()} onProject={onProject} />);
  fireEvent.click(screen.getByRole('button', { name: '2 agents' }));
  expect(screen.getByText('#exa-1: Testing')).toBeTruthy();
  expect(screen.getByText('no news for 4 min')).toBeTruthy();
  expect(screen.getAllByText('working')).toHaveLength(2);
  fireEvent.click(screen.getByText('Working without a goal'));
  expect(onProject).toHaveBeenCalledWith('p');
});
