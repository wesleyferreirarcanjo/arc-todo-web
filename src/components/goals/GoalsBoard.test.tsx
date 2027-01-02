import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetBoardGoals } from '../../hooks/useBoardGoals';
import type { GoalsLive } from '../../hooks/useGoalsLive';
import type { GoalCard, GoalProjectSummary, GoalSystem } from '../../lib/api/goals';
import { rowsOf } from '../../lib/goals/model';
import type { GoalsRoute } from '../../lib/goals/route';
import { GoalsBoard } from './GoalsBoard';

const api = vi.hoisted(() => ({ fetchGoals: vi.fn(), fetchGoalSystems: vi.fn(), patchGoal: vi.fn() }));
vi.mock('../../lib/api/goals', () => api);
const live = vi.hoisted(() => ({
  value: { goals: new Map(), runs: [], needs: 0, connected: true, projects: new Map() } as GoalsLive,
}));
vi.mock('../../hooks/useGoalsLive', () => ({ useGoalsLive: () => live.value }));

const card = (id: string, over: Partial<GoalCard> = {}): GoalCard => ({
  id,
  displayId: `#pos-${id}`,
  title: `Goal ${id}`,
  kind: 'goal',
  projectId: 'p1',
  systemId: 's1',
  featureId: 'f1',
  stage: 'ready',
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
  canStart: true,
  ...over,
});
const need = { id: 'n1', kind: 'decide' as const, question: 'Which day?' };

const features: GoalSystem[] = [
  { id: 'f1', name: 'Weekly repeat', parentId: 's1' },
  { id: 'f0', name: 'Calendar days', parentId: 's1', shared: true },
  { id: 'f2', name: 'Best hour', parentId: 's1' },
];

describe('rowsOf', () => {
  it('puts the shared part first and "Not placed yet" last, and keeps a feature without goals', () => {
    const rows = rowsOf([card('1', { featureId: null }), card('2', { stage: 'done' }), card('3', { need })], features);
    expect(rows.map((row) => row.feature?.id ?? null)).toEqual(['f0', 'f1', 'f2', null]);
    expect(rows[0].shared).toBe(true);
    expect(rows[1].cells.done.map((goal) => goal.id)).toEqual(['2']);
    expect(rows[1].cells.ready.map((goal) => goal.id)).toEqual(['3']);
    expect(rows[2].cells.ready).toEqual([]);
  });

  it('has no "Not placed yet" row when every goal has a feature', () => {
    expect(rowsOf([card('1')], features).map((row) => row.feature?.id)).toEqual(['f0', 'f1', 'f2']);
  });
});

const project = {
  projectId: 'p1',
  organizationId: 'o1',
  name: 'Post Infinito',
  acronym: 'POS',
  color: null,
  blocks: [],
  needs: [],
  ready: 0,
} as GoalProjectSummary;

const onStart = vi.fn();
const go = vi.fn();

function show(route: Partial<GoalsRoute> = {}) {
  render(
    <GoalsBoard
      route={{ project: 'pos', system: null, view: 'board', goal: null, ...route }}
      go={go}
      projects={[project]}
      project={project}
      openGoal={vi.fn()}
      picked={[]}
      onStart={onStart}
    />,
    { wrapper: MemoryRouter },
  );
}

beforeEach(() => {
  api.fetchGoals.mockResolvedValue({
    items: [
      card('1', { need }),
      card('2', { kind: 'bug', stage: 'done' }),
      card('3', { stage: 'backlog', place: 'later', featureId: null }),
      card('4'),
    ],
    next: null,
  });
  api.fetchGoalSystems.mockResolvedValue([{ id: 's1', name: 'Calendar' }, ...features]);
  api.patchGoal.mockResolvedValue({});
});
afterEach(() => {
  cleanup();
  resetBoardGoals();
  localStorage.clear();
  vi.clearAllMocks();
});

const column = (name: string) => screen.getByRole('region', { name: new RegExp(`^${name} column`) });

/** Every card has its menu in the page; this is the one of the fourth goal. */
const menuItem = (name: string) => within(screen.getByRole('menu', { name: 'Move #pos-4', hidden: true })).getByRole('menuitem', { name, hidden: true });

describe('GoalsBoard', () => {
  it('shows the five columns, and keeps a later idea out of the top of the backlog', async () => {
    show();
    expect(await screen.findByText('Goal 1')).toBeInTheDocument();
    expect(column('Ready')).toHaveAccessibleName('Ready column, 2 goals');
    expect(screen.queryByText('Goal 3')).not.toBeInTheDocument();
    fireEvent.click(within(column('Backlog')).getByRole('button', { name: 'See all 1' }));
    expect(go).toHaveBeenCalledWith({ view: 'backlog' });
  });

  it('mounts the first screen of a column, then the rest', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => card(`${i + 10}`, { stage: 'discuss' }));
    api.fetchGoals.mockResolvedValue({ items: ten, next: null });
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => frames.push(callback));
    show();
    await screen.findByText('Goal 10');
    const cards = () => within(column('Discuss')).getAllByText(/^Goal \d+$/);
    expect(cards()).toHaveLength(Math.ceil(window.innerHeight / 150));
    act(() => {
      while (frames.length) frames.shift()!(0);
    });
    expect(cards()).toHaveLength(10);
    vi.mocked(window.requestAnimationFrame).mockRestore();
  });

  it('filters bugs and picks every ready goal that does not need the person', async () => {
    show();
    await screen.findByText('Goal 1');
    fireEvent.click(screen.getByRole('button', { name: 'Pick all' }));
    expect(onStart).toHaveBeenLastCalledWith(['4']);
    const kinds = screen.getByRole('listbox', { name: 'Kind', hidden: true });
    fireEvent.click(within(kinds).getByRole('option', { name: 'Bug', hidden: true }));
    expect(screen.queryByText('Goal 4')).not.toBeInTheDocument();
    expect(screen.getByText('Goal 2')).toBeInTheDocument();
  });

  it('counts the needs of a folded row and remembers the fold', async () => {
    show({ system: 's1' });
    const fold = await screen.findByRole('button', { name: 'Fold Weekly repeat' });
    fireEvent.click(fold);
    const row = screen.getByRole('region', { name: 'Weekly repeat' });
    expect(within(row).getByText('1 needs you')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Open Weekly repeat' })).toHaveAttribute('aria-expanded', 'false');
    expect(localStorage.getItem('arc_todo_goals_folded:p1:s1')).toBe('["f1"]');
    expect(screen.getByRole('region', { name: 'Best hour' })).toBeInTheDocument();
  });

  it('asks before a move to Done by hand, and moves to Discuss at once', async () => {
    show();
    await screen.findByText('Goal 4');
    fireEvent.click(screen.getByRole('button', { name: 'Move #pos-4' }));
    fireEvent.click(menuItem('Move to Done'));
    expect(api.patchGoal).not.toHaveBeenCalled();
    expect(screen.getByText('Move without proof?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    fireEvent.click(screen.getByRole('button', { name: 'Move #pos-4' }));
    fireEvent.click(menuItem('Move to Discuss'));
    expect(api.patchGoal).toHaveBeenCalledWith('o1', 'p1', '4', { stage: 'discuss' });
    expect(within(column('Discuss')).getByText('Goal 4')).toBeInTheDocument();
  });
});
