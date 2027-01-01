import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetBoardGoals } from '../../hooks/useBoardGoals';
import type { GoalsLive } from '../../hooks/useGoalsLive';
import type { Goal, GoalCard, GoalProjectSummary } from '../../lib/api/goals';
import { GoalsBoard } from './GoalsBoard';
import { NowFooter, registeredNow } from './NowPiece';
import { StartTray } from './StartTray';
import type { GoalsSlotProps } from './slots';

const api = vi.hoisted(() => ({
  fetchGoals: vi.fn(),
  fetchGoalSystems: vi.fn(),
  patchGoal: vi.fn(),
  createGoalBatch: vi.fn(),
}));
vi.mock('../../lib/api/goals', () => api);
const live = vi.hoisted(() => ({
  value: { goals: new Map(), runs: [], needs: 0, connected: true, projects: new Map() } as GoalsLive,
}));
vi.mock('../../hooks/useGoalsLive', () => ({ useGoalsLive: () => live.value }));
const clipboard = vi.hoisted(() => ({ copy: vi.fn() }));
vi.mock('../../lib/taskCopy', () => ({ copyTextToClipboard: clipboard.copy }));

const card = (id: string, over: Partial<GoalCard> = {}) =>
  ({
    id, displayId: `#pos-${id}`, title: `Goal ${id}`, kind: 'goal', projectId: 'p1', systemId: 's1', featureId: 'f1',
    stage: 'ready', place: 'next', need: null, stopped: false, waitsFor: [], canStart: true,
    jobs: { done: 0, total: 0 }, lines: { done: 0, total: 0 }, ...over,
  }) as GoalCard;

const project = (projectId: string, name: string) =>
  ({ projectId, organizationId: 'o1', name, acronym: name, color: null, blocks: [], needs: [], ready: 0 }) as GoalProjectSummary;
const projects = [project('p1', 'post-infinito'), project('p2', 'fotoentrega')];

function Page({ system = null, one = true }: { system?: string | null; one?: boolean }) {
  const [picked, setPicked] = useState<string[]>([]);
  const slot: GoalsSlotProps = {
    route: { project: one ? 'post-infinito' : null, system, view: 'board', goal: null },
    go: vi.fn(),
    projects,
    project: one ? projects[0] : null,
    openGoal: vi.fn(),
    picked,
    onStart: setPicked,
  };
  return (
    <MemoryRouter>
      <GoalsBoard {...slot} />
      <StartTray {...slot} goalIds={picked} onClose={() => setPicked([])} />
    </MemoryRouter>
  );
}

const tray = () => screen.getByRole('region', { name: 'Goals to start' });
const chips = () => within(tray()).getAllByRole('listitem').map((item) => item.textContent);
const press = async (element: HTMLElement) => act(async () => void fireEvent.click(element));
const serve = (goals: GoalCard[]) => api.fetchGoals.mockResolvedValue({ items: goals, next: null });

beforeEach(() => {
  localStorage.clear();
  api.fetchGoalSystems.mockResolvedValue([
    { id: 's1', name: 'Calendar' },
    { id: 'f1', name: 'Weekly repeat', parentId: 's1' },
  ]);
  api.createGoalBatch.mockReset().mockImplementation(async (_o, projectId) => ({
    id: `batch-${projectId}`,
    text: `/goal text of ${projectId}\nsecond line`,
    waiting: [],
  }));
  clipboard.copy.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  resetBoardGoals();
});

it('fills one tray from the card, the feature row and the system', async () => {
  serve([card('1'), card('2'), card('3', { featureId: null, waitsFor: ['#pos-1'], canStart: false })]);
  render(<Page system="s1" />);

  await press(await screen.findByRole('checkbox', { name: 'Pick Goal 3 to start' }));
  expect(chips()).toEqual(['#pos-3']);
  expect(tray().textContent).toContain('#pos-3 starts after #pos-1');
  await press(await screen.findByRole('button', { name: 'Start Weekly repeat' }));
  expect(chips()).toEqual(['#pos-3', '#pos-1', '#pos-2']);
  await press(within(tray()).getByRole('button', { name: 'Remove #pos-1' }));
  await press(screen.getByRole('button', { name: 'Start all ready' }));
  expect(chips()).toEqual(['#pos-3', '#pos-2', '#pos-1']);
  expect(within(tray()).getByText('3 picked')).toBeTruthy();

  await press(within(tray()).getByRole('button', { name: 'Clear' }));
  expect(screen.queryByRole('checkbox', { checked: true })).toBeNull();
});

it('copies exactly the API text, remembers the choice, and waits until a goal runs', async () => {
  serve([card('1'), card('2')]);
  const view = render(<Page />);
  await press(await screen.findByRole('button', { name: 'Pick all' }));
  await press(within(tray()).getByRole('radio', { name: 'Codex' }));
  expect(within(tray()).queryByRole('radiogroup', { name: /agents/i })).toBeNull();
  expect(within(tray()).queryByText(/agents/i)).toBeNull();
  await press(within(tray()).getByRole('button', { name: 'Copy to start' }));

  expect(api.createGoalBatch).toHaveBeenCalledWith('o1', 'p1', { goal_ids: ['1', '2'], tool: 'codex' });
  expect(clipboard.copy).toHaveBeenCalledWith('/goal text of p1\nsecond line');
  expect(tray().textContent).toContain('Waiting for the AI in post-infinito');
  expect(screen.queryByRole('checkbox', { checked: true })).toBeNull();

  // Closing the page changes nothing: the batch still waits and can be copied again.
  view.unmount();
  resetBoardGoals();
  render(<Page />);
  await press(await screen.findByRole('button', { name: 'Copy again' }));
  expect(clipboard.copy).toHaveBeenCalledTimes(2);
  expect(api.createGoalBatch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(localStorage.getItem('arc_todo_goals_start:p1')!)).toEqual({ tool: 'codex' });

  cleanup();
  resetBoardGoals();
  serve([card('1', { stage: 'running' }), card('2')]);
  render(<Page />);
  await screen.findByRole('checkbox', { name: 'Pick Goal 2 to start' });
  expect(screen.queryByRole('region', { name: 'Goals to start' })).toBeNull();
  expect(localStorage.getItem('arc_todo_goals_batches')).toBe('[]');
});

it('asks once for each project and shows the text when the browser refuses to copy', async () => {
  serve([card('1'), card('5', { projectId: 'p2' })]);
  clipboard.copy.mockRejectedValue(new Error('Copy failed'));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  render(<Page one={false} />);
  await press(await screen.findByRole('button', { name: 'Pick all' }));

  await press(within(tray()).getByRole('button', { name: 'Copy to start in post-infinito' }));
  expect((screen.getByRole('textbox', { name: 'Text to start' }) as HTMLTextAreaElement).value).toBe(
    '/goal text of p1\nsecond line',
  );
  expect(chips()).toEqual(['#pos-1', '#pos-5']);
  await press(within(tray()).getByRole('button', { name: 'Copy to start in fotoentrega' }));
  expect(api.createGoalBatch.mock.calls.map((call) => [call[1], call[2].goal_ids])).toEqual([
    ['p1', ['1']],
    ['p2', ['5']],
  ]);
});

it('keeps the AI of an older stored choice and drops its number of agents', async () => {
  localStorage.setItem('arc_todo_goals_start:p1', JSON.stringify({ tool: 'codex', agents: 3 }));
  serve([card('1'), card('2')]);
  render(<Page />);
  await press(await screen.findByRole('button', { name: 'Pick all' }));
  expect(within(tray()).getByRole('radio', { name: 'Codex' })).toBeChecked();
  await press(within(tray()).getByRole('button', { name: 'Copy to start' }));
  expect(api.createGoalBatch).toHaveBeenCalledWith('o1', 'p1', { goal_ids: ['1', '2'], tool: 'codex' });
});

it('starts one goal from the Ready part of the goal window', async () => {
  live.value = { ...live.value, projects: new Map([['p1', projects[0]]]) };
  const Ready = registeredNow('ready')!;
  const footer = document.body.appendChild(document.createElement('div'));
  render(
    <NowFooter.Provider value={footer}>
      <Ready goal={card('1') as unknown as Goal} orgId="o1" save={vi.fn()} refresh={vi.fn()} />
    </NowFooter.Provider>,
  );
  await press(screen.getByRole('radio', { name: 'Other' }));
  await press(screen.getByRole('button', { name: 'Copy to start' }));
  expect(api.createGoalBatch).toHaveBeenCalledWith('o1', 'p1', { goal_ids: ['1'], tool: 'other' });
  expect(screen.getByText('Waiting for the AI in post-infinito')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Copy again' })).toBeTruthy();
});
