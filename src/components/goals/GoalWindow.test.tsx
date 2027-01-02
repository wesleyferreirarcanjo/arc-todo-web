import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Goal, GoalCard, GoalProjectSummary } from '../../lib/api/goals';
import type { GoalsRoute } from '../../lib/goals/route';
import { GoalWindowSlot } from './GoalWindowSlot';

const fake = vi.hoisted(() => ({
  live: { goals: new Map(), runs: [], projects: new Map(), needs: 0, connected: true } as any,
  listeners: new Set<() => void>(),
  full: new Map<string, any>(),
  patch: vi.fn(async () => ({})),
  save: vi.fn(async () => ({ items: [{ id: 'new' }] })),
  remove: vi.fn(async () => ({})),
}));

vi.mock('../../hooks/useGoalsLive', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    useGoalsLive: () =>
      useSyncExternalStore(
        (listener) => {
          fake.listeners.add(listener);
          return () => fake.listeners.delete(listener);
        },
        () => fake.live,
      ),
  };
});
vi.mock('../../lib/api/goals', () => ({
  patchGoal: fake.patch,
  fetchGoalSystems: async () => [{ id: 's', name: 'Calendar' }],
  fetchGoal: async (_o: string, _p: string, id: string) => structuredClone(fake.full.get(id)),
  fetchGoals: async () => ({ items: [...fake.full.values()], next: null }),
}));
vi.mock('../../lib/api/goalWindow', () => ({
  saveGoals: fake.save,
  updateGoalLine: vi.fn(),
  removeGoalLine: fake.remove,
  fetchGoalDiscussion: async () => null,
}));

const card = (n: number, over: Partial<GoalCard> = {}) =>
  ({
    id: `g${n}`, displayId: `#arc-${n}`, title: `Goal ${n}`, kind: 'goal', projectId: 'p', systemId: 's',
    featureId: null, stage: 'running', place: null, size: null, need: null, stopped: false, waitsFor: [],
    jobs: { done: 0, total: 1 }, lines: { done: 0, total: 1 }, suggestion: null, ...over,
  }) as GoalCard;

const full = (n: number) =>
  ({
    ...card(n), objective: 'Do it', limits: [], needs: [], notes: [], rules: [],
    jobs: [{ id: 'j', title: 'Check the phone', state: 'working', steps: [], stepAt: null }],
    lines: [{ id: 'l', position: 0, text: 'It works', done: false, proof: null }],
  }) as unknown as Goal;

const summary = [{ projectId: 'p', organizationId: 'o', name: 'Arc', acronym: 'arc', needs: [], blocks: [], ready: 0 }] as unknown as GoalProjectSummary[];

function Page({ start = null }: { start?: string | null }) {
  const [route, setRoute] = useState<GoalsRoute>({ project: 'arc', system: null, view: 'board', goal: start });
  const [creating, setCreating] = useState(false);
  const go = (patch: Partial<GoalsRoute>) => setRoute((now) => ({ ...now, ...patch }));
  return (
    <MemoryRouter>
      {[1, 2, 3].map((n) => (
        <button key={n} data-goal={`g${n}`} onClick={() => go({ goal: String(n) })}>
          Card {n}
        </button>
      ))}
      <button onClick={() => setCreating(true)}>New</button>
      <output>{route.goal}</output>
      <GoalWindowSlot
        route={route}
        go={go}
        projects={summary}
        project={summary[0]}
        openGoal={() => undefined}
        onStart={() => undefined}
        creating={creating}
        onCreateClose={() => setCreating(false)}
      />
    </MemoryRouter>
  );
}

const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))));
const click = async (element: Element) => {
  fireEvent.click(element);
  await settle();
};
const live = async (goal: GoalCard) => {
  act(() => {
    fake.live = { ...fake.live, goals: new Map(fake.live.goals).set(goal.id, goal) };
    fake.listeners.forEach((listener) => listener());
  });
  await settle();
};
const dialog = (name: string) => screen.getByRole('dialog', { name });
const now = () => screen.getByRole('region', { name: 'Now' });

beforeEach(() => {
  fake.live = { ...fake.live, goals: new Map(), projects: new Map([['p', { ...summary[0] }]]) };
  fake.full = new Map([1, 2, 3].map((n) => [`g${n}`, full(n)]));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('opens from the address, names number, stage and system, and reads the goal', async () => {
  render(<Page start="2" />);
  await settle();
  const window = dialog('Goal 2');
  expect(within(window).getByText('#arc-2 · Running · Calendar')).toBeInTheDocument();
  expect(within(window).getByText('Check the phone', { selector: 'span' })).toBeInTheDocument();
});

it('follows the order on the page with the arrows, and Escape returns focus to the card', async () => {
  render(<Page />);
  const opener = screen.getByRole('button', { name: 'Card 1' });
  opener.focus();
  await click(opener);
  await click(screen.getByRole('button', { name: 'Next goal' }));
  expect(dialog('Goal 2')).toBeInTheDocument();
  await click(screen.getByRole('button', { name: 'Previous goal' }));
  await click(screen.getByRole('button', { name: 'Previous goal' }));
  expect(dialog('Goal 3')).toBeInTheDocument();
  // Five quick presses: the goal of the last one stays.
  for (let press = 0; press < 5; press += 1) fireEvent.click(screen.getByRole('button', { name: 'Next goal' }));
  await settle();
  expect(dialog('Goal 2')).toBeInTheDocument();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(opener).toHaveFocus();
});

it('keeps Now and the typed field when only a job changes, and gives a new Now when the stage changes', async () => {
  render(<Page start="1" />);
  await settle();
  await click(screen.getByRole('button', { name: 'Edit' }));
  const field = screen.getByLabelText('New line');
  fireEvent.change(field, { target: { value: 'Half typed' } });
  const before = now();

  fake.full.get('g1').jobs[0].title = 'Check the tablet';
  await live(card(1, { jobs: { done: 0, total: 2 } }));
  expect(screen.getByText('Check the tablet', { selector: 'span' })).toBeInTheDocument();
  expect(now()).toBe(before);
  expect(screen.getByLabelText('New line')).toBe(field);
  expect(field).toHaveValue('Half typed');

  fake.full.get('g1').lines[0] = { id: 'l', position: 0, text: 'It works', done: true, proof: { text: 'Tests', by: 'x' } };
  await live(card(1, { lines: { done: 1, total: 1 } }));
  await click(screen.getByRole('button', { name: 'Stop editing' }));
  expect(screen.getByText('Proof: Tests', { exact: false })).toBeInTheDocument();
  expect(now()).toBe(before);
  await click(screen.getByRole('button', { name: 'Edit' }));
  const again = screen.getByLabelText('New line');

  fake.full.get('g1').stage = 'done';
  await live(card(1, { stage: 'done' }));
  expect(now()).not.toBe(before);
  expect(screen.getByLabelText('New line')).toBe(again);
});

it('asks before it removes a line that has proof', async () => {
  fake.full.get('g1').lines[0] = { id: 'l', position: 0, text: 'It works', done: true, proof: { text: 'Tests', by: 'Claude' } };
  render(<Page start="1" />);
  await settle();
  expect(screen.getByText('Proof: Tests', { exact: false })).toBeInTheDocument();
  await click(screen.getByRole('button', { name: 'Edit' }));
  await click(screen.getByRole('button', { name: 'Remove line 1' }));
  expect(fake.remove).not.toHaveBeenCalled();
  await click(screen.getByRole('button', { name: 'Remove line' }));
  expect(fake.remove).toHaveBeenCalledWith('o', 'p', 'g1', 'l');
});

it('saves a bug from one sentence and takes it back with Undo', async () => {
  render(<Page />);
  await click(screen.getByRole('button', { name: 'New' }));
  await click(screen.getByRole('radio', { name: 'Bug' }));
  await click(screen.getByRole('button', { name: 'Report bug' }));
  expect(fake.save).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('What goes wrong?'), { target: { value: 'The date is wrong' } });
  await click(screen.getByRole('button', { name: 'Report bug' }));
  expect(fake.save).toHaveBeenCalledWith('o', 'p', [{ title: 'The date is wrong', kind: 'bug', place: 'new' }]);
  await click(screen.getByRole('button', { name: 'Undo' }));
  expect(fake.patch).toHaveBeenCalledWith('o', 'p', 'new', { place: 'dropped' });
});

it('does not say the person stopped a goal that only arrived stopped from the old board', async () => {
  const note = (agent: string) => ({ id: agent, kind: 'handoff', agent, body: { done: '', next: '' }, createdAt: '2026-01-01T00:00:00Z' });
  const stopped = (n: number, agents: string[]) =>
    fake.full.set(`g${n}`, { ...full(n), stopped: true, notes: agents.map(note) } as Goal);
  stopped(1, ['import']);
  stopped(2, ['import', 'claude-code']);
  const { unmount } = render(<Page start="1" />);
  await settle();
  expect(within(now()).getByText('Stopped when it moved to Goals')).toBeInTheDocument();
  expect(within(now()).queryByText('Stopped by you')).toBeNull();
  unmount();
  render(<Page start="2" />);
  await settle();
  expect(within(now()).getByText('Stopped by you')).toBeInTheDocument();
});

it('lists the steps of the module with the planned agents', async () => {
  fake.full.set('g1', { ...full(1), agents: 3 });
  render(<Page start="1" />);
  await settle();
  const window = dialog('Goal 1');
  expect(within(window).getByRole('heading', { name: 'Steps' })).toBeInTheDocument();
  expect(within(window).getByText('3 agents planned')).toBeInTheDocument();
  expect(within(window).getByRole('list', { name: 'Working now' })).toHaveTextContent('Check the phone');
});

it('changes the kind, also of a done goal, and goes back when the save fails', async () => {
  vi.spyOn(console, 'error').mockImplementationOnce(() => undefined);
  fake.full.set('g1', { ...full(1), stage: 'done' } as Goal);
  render(<Page start="1" />);
  await settle();
  const kind = screen.getByRole('combobox', { name: 'Kind' });
  const choose = (name: string) =>
    click(within(screen.getByRole('listbox', { name: 'Kind', hidden: true })).getByRole('option', { name, hidden: true }));
  expect(kind).toHaveTextContent('No kind yet');
  expect(screen.queryByRole('option', { name: 'No kind yet', hidden: true })).toBeNull();

  await choose('Rewrite');
  expect(fake.patch).toHaveBeenCalledWith('o', 'p', 'g1', { kind: 'rewrite' });
  expect(kind).toHaveTextContent('Rewrite');

  fake.patch.mockRejectedValueOnce(new Error('Could not save that.'));
  await choose('Upkeep');
  expect(screen.getByText('Could not save that.')).toBeInTheDocument();
  expect(kind).toHaveTextContent('No kind yet');
});
