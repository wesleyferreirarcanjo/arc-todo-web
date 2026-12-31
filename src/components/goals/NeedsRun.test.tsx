import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/api/client';
import type { Goal, GoalCard, GoalProjectSummary } from '../../lib/api/goals';
import type { GoalsRoute } from '../../lib/goals/route';
import { GoalWindowSlot } from './GoalWindowSlot';

const fake = vi.hoisted(() => ({
  live: { goals: new Map(), runs: [], projects: new Map(), needs: 0, connected: true } as any,
  listeners: new Set<() => void>(),
  full: new Map<string, any>(),
  answer: vi.fn(async () => ({})),
  undo: vi.fn(async () => ({})),
  patch: vi.fn(async () => ({})),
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
  fetchGoalSystems: async () => [],
  fetchGoal: async (_o: string, _p: string, id: string) => structuredClone(fake.full.get(id)),
  fetchGoals: async () => ({ items: [...fake.full.values()], next: null }),
  answerNeed: fake.answer,
  undoNeed: fake.undo,
}));
vi.mock('../../lib/api/goalWindow', () => ({
  saveGoals: vi.fn(),
  updateGoalLine: vi.fn(),
  removeGoalLine: vi.fn(),
  fetchGoalDiscussion: async () => null,
}));
vi.mock('../../lib/api/projects', () => ({ fetchAssignableUsers: async () => [{ id: 'u', username: 'ana' }] }));

const decide = {
  question: 'What should change?',
  why: 'People see it every week.',
  options: [
    { id: 'one', label: 'Only this one', good: 'Safe', bad: 'Slow' },
    { id: 'next', label: 'This and the next', good: 'Expected', bad: 'One more step' },
  ],
  recommended: 'next',
  rule: 'Change {answer}',
};
const approve = { ask: 'Does the payment look right?', url: 'https://test.local/pix', checked: ['Phone'], build: 'b1' };

const goal = (n: number, kind: 'decide' | 'approve' | null, over: Partial<Goal> = {}) => {
  const body = kind === 'decide' ? decide : approve;
  const need = kind ? { id: `n${n}`, kind, question: kind === 'decide' ? decide.question : approve.ask } : null;
  return {
    id: `g${n}`, displayId: `#arc-${n}`, title: `Goal ${n}`, kind: 'goal', projectId: 'p', systemId: null,
    featureId: null, stage: 'running', place: null, size: null, need, stopped: false, waitsFor: [],
    suggestion: null, objective: '', limits: [], notes: [], rules: [], jobs: [], lines: [],
    needs: kind ? [{ id: `n${n}`, kind, body, state: 'open', answeredById: null }] : [],
    ...over,
  } as unknown as Goal;
};

let clock = 0;
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))));
/** A press on a question that has been on the screen long enough. */
const press = async (element: Element) => {
  clock += 400;
  fireEvent.click(element);
  await settle();
};
const card = (id: string, over: Partial<GoalCard>) =>
  act(async () => {
    fake.live = { ...fake.live, goals: new Map(fake.live.goals).set(id, { ...fake.live.goals.get(id), ...over }) };
    fake.listeners.forEach((listener) => listener());
    await new Promise((done) => setTimeout(done, 0));
  });
const dialog = () => screen.getByRole('dialog');
const title = () => within(dialog()).getByRole('heading', { level: 3, name: /\?$/ }).textContent;
const option = (name: RegExp) => within(dialog()).getByRole('radio', { name });
const button = (name: string) => screen.getByRole('button', { name });

function Page({ others = 0 }: { others?: number }) {
  const [route, setRoute] = useState<GoalsRoute>({ project: 'arc', system: null, view: 'board', goal: null });
  const [run, setRun] = useState<GoalCard[] | null>(null);
  const needs = [...fake.full.values()].filter((g) => g.need) as GoalCard[];
  const row = (projectId: string, acronym: string, list: GoalCard[]) =>
    ({ projectId, organizationId: 'o', name: acronym, acronym, needs: list, blocks: [], ready: 0 }) as unknown as GoalProjectSummary;
  const projects = [row('p', 'arc', needs), row('q', 'cms', Array(others).fill(needs[0]))];
  return (
    <MemoryRouter>
      <button
        onClick={() => {
          setRun(needs);
          setRoute((now) => ({ ...now, goal: needs[0].displayId.split('-')[1] }));
        }}
      >
        Needs you
      </button>
      <GoalWindowSlot
        route={route}
        go={(patch) => setRoute((now) => ({ ...now, ...patch }))}
        projects={projects}
        project={projects[0]}
        openGoal={() => undefined}
        onStart={() => undefined}
        creating={false}
        onCreateClose={() => undefined}
        run={run}
        onRun={setRun}
      />
    </MemoryRouter>
  );
}

const start = async (others?: number) => {
  render(<Page others={others} />);
  fireEvent.click(button('Needs you'));
  await settle();
};

beforeEach(() => {
  clock = 1000;
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
  fake.full = new Map([goal(1, 'decide'), goal(2, 'approve')].map((g) => [g.id, g]));
  fake.live = {
    ...fake.live,
    // A card of the live list carries no needs, only the goal that is read does.
    goals: new Map([...fake.full].map(([id, { needs, ...rest }]) => [id, rest])),
    projects: new Map([['p', { projectId: 'p', organizationId: 'o', name: 'Arc' }]]),
  };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

it('answers with one press, moves on, and Undo brings the question back in its place', async () => {
  await start();
  expect(screen.getByText('1 of 2')).toBeInTheDocument();
  // The recommended option comes first.
  expect(within(dialog()).getAllByRole('radio')[0]).toHaveAccessibleName(/This and the next/);
  await press(option(/Only this one/));
  expect(fake.answer).toHaveBeenCalledWith('o', 'p', 'g1', 'n1', { optionId: 'one' });
  expect(screen.getByText('2 of 2')).toBeInTheDocument();
  expect(title()).toBe(approve.ask);
  expect(document.activeElement).toHaveTextContent(approve.ask);
  expect(within(dialog()).getByText('#arc-1: Only this one')).toBeInTheDocument();
  await press(within(dialog()).getByRole('button', { name: 'Undo' }));
  expect(fake.undo).toHaveBeenCalledWith('o', 'p', 'g1', 'n1');
  expect(screen.getByText('1 of 2')).toBeInTheDocument();
  expect(option(/Only this one/)).not.toBeChecked();
});

it('closes after the last answer and counts what waits in other projects', async () => {
  await start(2);
  await press(option(/Only this one/));
  await press(button('Looks right'));
  expect(fake.answer).toHaveBeenLastCalledWith('o', 'p', 'g2', 'n2', { ok: true, build: 'b1' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText('Nothing else needs you. 2 more in other projects')).toBeInTheDocument();
});

it('counts a press only for a question on the screen for 300 ms', async () => {
  await start();
  clock += 100;
  fireEvent.click(option(/Only this one/));
  expect(fake.answer).not.toHaveBeenCalled();
  clock += 400;
  fireEvent.click(option(/Only this one/));
  fireEvent.click(option(/This and the next/));
  await settle();
  // The second press landed before "Looks right" had been shown long enough.
  fireEvent.click(button('Looks right'));
  expect(fake.answer).toHaveBeenCalledTimes(1);
});

it('chooses with a digit; arrows only move between options', async () => {
  await start();
  const [first, second] = within(dialog()).getAllByRole('radio');
  clock += 400;
  first.focus();
  fireEvent.keyDown(first, { key: 'ArrowRight' });
  expect(second).toHaveFocus();
  expect(fake.answer).not.toHaveBeenCalled();
  fireEvent.keyDown(second, { key: '2' });
  await settle();
  expect(fake.answer).toHaveBeenCalledWith('o', 'p', 'g1', 'n1', { optionId: 'one' });
});

it('gives the link what the extension needs to open the screen', async () => {
  await start();
  await press(option(/Only this one/));
  const link = within(dialog()).getByRole('link', { name: 'Open the screen' });
  expect(link).toHaveAttribute('href', approve.url);
  expect(link.dataset).toMatchObject({ arcApprove: 'n2', org: 'o', project: 'p', goal: 'g2' });
});

it('does not send "Not yet" without a note', async () => {
  await start();
  await press(option(/Only this one/));
  await press(button('Not yet'));
  await press(button('Send back'));
  expect(screen.getByText('Say what is not right')).toBeInTheDocument();
  expect(fake.answer).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText('What is not right yet?'), { target: { value: 'The price is cut off' } });
  await press(button('Send back'));
  expect(fake.answer).toHaveBeenLastCalledWith('o', 'p', 'g2', 'n2', { ok: false, note: 'The price is cut off', build: 'b1' });
});

it('asks to look again after a 409 for a new build, without counting it', async () => {
  await start();
  await press(option(/Only this one/));
  fake.answer.mockRejectedValueOnce(new ApiError('Newer build', 409));
  const newer = goal(2, 'approve');
  newer.needs = [{ ...newer.needs[0], body: { ...approve, build: 'b2' } } as Goal['needs'][number]];
  fake.full.set('g2', newer);
  await press(button('Looks right'));
  expect(within(dialog()).getByText('The screen changed. Look again')).toBeInTheDocument();
  expect(screen.getByText('2 of 2')).toBeInTheDocument();
  expect(screen.queryByText('Nothing else needs you')).toBeNull();
  // Told once: the next press answers for the build now on the screen.
  await press(button('Looks right'));
  expect(fake.answer).toHaveBeenCalledTimes(3);
  expect(fake.answer).toHaveBeenLastCalledWith('o', 'p', 'g2', 'n2', { ok: true, build: 'b2' });
});

it('does not approve a build that changed live while the question was open', async () => {
  await start();
  await press(option(/Only this one/));
  const newer = goal(2, 'approve');
  newer.needs = [{ ...newer.needs[0], body: { ...approve, build: 'b2' } } as Goal['needs'][number]];
  fake.full.set('g2', newer);
  await card('g2', { title: 'Goal 2, rebuilt' });
  await press(button('Looks right'));
  expect(fake.answer).toHaveBeenCalledTimes(1);
  expect(within(dialog()).getByText('The screen changed. Look again')).toBeInTheDocument();
  // A second press at once does not count either.
  fireEvent.click(button('Looks right'));
  expect(fake.answer).toHaveBeenCalledTimes(1);
  await press(button('Looks right'));
  expect(fake.answer).toHaveBeenLastCalledWith('o', 'p', 'g2', 'n2', { ok: true, build: 'b2' });
});

/** Goal 2 after newer code: the approval asked about is withdrawn and a new one, with its own id, is open. */
const replaced = () => {
  const [old] = goal(2, 'approve').needs;
  const next = { ...old, id: 'n9', body: { ...approve, build: 'b2' } };
  return goal(2, 'approve', {
    need: { id: 'n9', kind: 'approve', question: approve.ask },
    needs: [{ ...old, state: 'withdrawn' }, next] as Goal['needs'],
  });
};

it('shows the approval that replaced the withdrawn one, and one press does not approve it', async () => {
  await start();
  await press(option(/Only this one/));
  fake.full.set('g2', replaced());
  await card('g2', { need: replaced().need });
  await settle();
  expect(within(dialog()).getByText('The screen changed. Look again')).toBeInTheDocument();
  expect(screen.queryByText(/was withdrawn/)).toBeNull();
  expect(screen.getByText('2 of 2')).toBeInTheDocument();
  await press(button('Looks right'));
  expect(fake.answer).toHaveBeenCalledTimes(1);
  await press(button('Looks right'));
  expect(fake.answer).toHaveBeenLastCalledWith('o', 'p', 'g2', 'n9', { ok: true, build: 'b2' });
});

it('after a 409 that names a new approval, shows it and waits for another press', async () => {
  await start();
  await press(option(/Only this one/));
  fake.answer.mockRejectedValueOnce(new ApiError('Newer build', 409));
  fake.full.set('g2', replaced());
  await press(button('Looks right'));
  // The live stream brings the card up to date.
  await card('g2', { need: replaced().need });
  await settle();
  expect(within(dialog()).getByText('The screen changed. Look again')).toBeInTheDocument();
  expect(fake.answer).toHaveBeenCalledTimes(2);
  await press(button('Looks right'));
  expect(fake.answer).toHaveBeenLastCalledWith('o', 'p', 'g2', 'n9', { ok: true, build: 'b2' });
});

it('brings a refused question back with the reason', async () => {
  await start();
  fake.answer.mockRejectedValueOnce(new ApiError('You cannot answer here', 403));
  await press(option(/Only this one/));
  expect(screen.getByText('1 of 2')).toBeInTheDocument();
  expect(within(dialog()).getByText('You cannot answer here')).toBeInTheDocument();
  expect(option(/Only this one/)).not.toBeChecked();
});

it('says who answered on another device and moves on', async () => {
  await start();
  fake.full.set('g1', goal(1, null, { needs: [{ id: 'n1', state: 'answered', answeredById: 'u' }] as Goal['needs'] }));
  await card('g1', { need: null });
  await settle();
  expect(screen.getByText('2 of 2')).toBeInTheDocument();
  expect(within(dialog()).getByText('ana answered #arc-1')).toBeInTheDocument();
  expect(fake.answer).not.toHaveBeenCalled();
});

it('lets a stopped goal carry on', async () => {
  const stopped = goal(3, null, { stopped: true });
  fake.full = new Map([['g3', { ...stopped, need: { id: 'gone', kind: 'decide', question: '?' } } as Goal]]);
  render(<Page />);
  // The page still counts it as waiting; the goal read from the server does not.
  const trigger = button('Needs you');
  fireEvent.click(trigger);
  fake.full.set('g3', stopped);
  fake.live = { ...fake.live, goals: new Map([['g3', stopped]]) };
  await settle();
  await press(button('Let it carry on'));
  expect(fake.patch).toHaveBeenCalledWith('o', 'p', 'g3', { stopped: false });
});
