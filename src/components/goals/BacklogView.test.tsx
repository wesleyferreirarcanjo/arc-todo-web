import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalsLive } from '../../hooks/useGoalsLive';
import { answerTip, bulkGoals, fetchTips, restoreGoals, type Before } from '../../lib/api/backlog';
import { fetchGoals, type GoalCard, type GoalProjectSummary } from '../../lib/api/goals';
import { saveGoals } from '../../lib/api/goalWindow';
import { BacklogView } from './BacklogView';

const live = vi.hoisted(() => ({
  value: { goals: new Map(), runs: [], needs: 0, connected: true, projects: new Map() } as GoalsLive,
}));
vi.mock('../../hooks/useGoalsLive', () => ({ useGoalsLive: () => live.value }));
vi.mock('../../lib/api/goals', () => ({ fetchGoals: vi.fn() }));
vi.mock('../../hooks/useBoardGoals', () => ({ useGoalSystems: () => new Map() }));
vi.mock('../../lib/api/goalWindow', () => ({ saveGoals: vi.fn() }));
vi.mock('../../lib/api/backlog', () => ({
  bulkGoals: vi.fn(),
  restoreGoals: vi.fn(),
  fetchTips: vi.fn(),
  answerTip: vi.fn(),
  fetchSortText: vi.fn(),
}));

const project = (projectId: string, name: string): GoalProjectSummary => ({
  projectId,
  organizationId: 'o1',
  name,
  acronym: name.toUpperCase(),
  color: null,
  blocks: [{ id: 'x', stage: 'backlog', need: null, kind: 'goal' }],
  needs: [],
  ready: 0,
});
const one = project('p1', 'One');

const goal = (n: number, over: Partial<GoalCard> = {}): GoalCard => ({
  id: `g${n}`,
  displayId: `#one-${n}`,
  title: `Item ${n}`,
  kind: 'goal',
  projectId: 'p1',
  systemId: null,
  featureId: null,
  stage: 'backlog',
  place: 'new',
  size: 'small',
  position: null,
  addedBy: 'person',
  suggestion: { place: 'next', size: 'small', why: 'People ask for it' },
  stopped: false,
  need: null,
  jobs: { done: 0, total: 0 },
  lines: { done: 0, total: 0 },
  waitsFor: [],
  canStart: false,
  ...over,
});

const before = (id: string): Before => ({
  id,
  stage: 'backlog',
  place: 'new',
  size: 'small',
  position: null,
  systemId: null,
  updatedAt: 'then',
});

async function open(items: GoalCard[], projects = [one], inProject: GoalProjectSummary | null = one) {
  vi.mocked(fetchGoals).mockResolvedValue({ items, next: null });
  render(
    <BacklogView
      route={{ project: inProject?.acronym ?? null, system: null, view: 'backlog', goal: null }}
      go={vi.fn()}
      projects={projects}
      project={inProject}
      openGoal={vi.fn()}
      picked={[]}
      onStart={vi.fn()}
    />,
  );
  if (items.length) await screen.findByText(items[0].title);
}

beforeEach(() => {
  vi.mocked(fetchTips).mockResolvedValue([]);
  vi.mocked(bulkGoals).mockImplementation(async (_o, _p, ids) => ({ changed: ids.map(before) }));
  vi.mocked(restoreGoals).mockResolvedValue({ changed: [] });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('BacklogView', () => {
  it('sends five pasted lines as one request', async () => {
    await open([]);
    vi.mocked(saveGoals).mockResolvedValue({ items: [1, 2, 3, 4, 5].map((n) => goal(n)) });
    fireEvent.paste(await screen.findByLabelText('Add to the backlog'), {
      clipboardData: { getData: () => 'a\nb\nc\nd\ne' },
    });
    expect(await screen.findByText('5 items added')).toBeInTheDocument();
    expect(saveGoals).toHaveBeenCalledTimes(1);
    expect(vi.mocked(saveGoals).mock.calls[0][2]).toHaveLength(5);
  });

  it('moves the focus to the next Accept, and Undo restores the rows from before', async () => {
    await open([goal(1), goal(2)]);
    await userEvent.click(screen.getByRole('button', { name: 'Accept for one-1: Next, small' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Accept for one-2: Next, small' })).toHaveFocus());
    expect(bulkGoals).toHaveBeenCalledWith('o1', 'p1', ['g1'], 'accept');
    await userEvent.click(await screen.findByRole('button', { name: 'Undo', hidden: true }));
    expect(restoreGoals).toHaveBeenCalledWith('o1', 'p1', [before('g1')]);
  });

  it('goes back with a message when the API refuses', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => undefined);
    vi.mocked(bulkGoals).mockRejectedValue(new Error('This item changed. Load it again.'));
    await open([goal(1)]);
    await userEvent.click(screen.getByRole('button', { name: 'Accept for one-1: Next, small' }));
    expect(await screen.findByText('This item changed. Load it again.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept for one-1: Next, small' })).toBeInTheDocument();
  });

  const choose = (name: string) =>
    fireEvent.click(within(screen.getByRole('listbox', { name: 'Kind', hidden: true })).getByRole('option', { name, hidden: true }));

  it('says when no goal has the chosen kind', async () => {
    await open([goal(1)]);
    choose('Rewrite');
    expect(await screen.findByText('No goals of this kind here')).toBeInTheDocument();
  });

  it('shows only bugs on request', async () => {
    await open([goal(1), goal(2, { kind: 'bug' })]);
    choose('Bug');
    await waitFor(() => expect(screen.queryByText('Item 1')).not.toBeInTheDocument());
    expect(screen.getByText('Item 2')).toBeInTheDocument();
  });

  it('picks a range with Shift and click', async () => {
    await open([1, 2, 3, 4].map((n) => goal(n)));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pick one-1 Item 1' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pick one-3 Item 3' }), { shiftKey: true });
    expect(screen.getByText('3 picked')).toBeInTheDocument();
  });

  it('shows 8 rows of a long group and the rest on request', async () => {
    await open(Array.from({ length: 22 }, (_, n) => goal(n + 1, { place: 'later' })));
    const later = screen.getByRole('region', { name: 'Later' });
    expect(within(later).getAllByRole('listitem')).toHaveLength(8);
    await userEvent.click(within(later).getByRole('button', { name: 'Show 14 more' }));
    expect(within(later).getAllByRole('listitem')).toHaveLength(22);
  });

  it('groups New and Next by project at all projects', async () => {
    const two = project('p2', 'Two');
    await open(
      [goal(1), goal(2, { projectId: 'p2' }), goal(3, { place: 'next' }), goal(4, { projectId: 'p2', place: 'next' })],
      [one, two],
      null,
    );
    for (const name of ['New', 'Next']) {
      const section = screen.getByRole('region', { name });
      expect(within(section).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['One1', 'Two1']);
    }
  });

  it('moves a row in Next with the arrow keys on its handle and keeps the focus there', async () => {
    await open([goal(1, { place: 'next', position: 1 }), goal(2, { place: 'next', position: 2 })]);
    const handle = () => screen.getByRole('button', { name: /^Move one-1,/ });
    handle().focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(bulkGoals).toHaveBeenCalledWith('o1', 'p1', ['g1'], { before: null });
    expect(screen.getByText('one-1 is now 2 of 2')).toBeInTheDocument();
    await waitFor(() => expect(handle()).toHaveFocus());
  });

  const group = { id: 't1', projectId: 'p1', kind: 'group' as const, goalIds: ['g1', 'g2'], ask: 'One module?', why: 'Same screen' };

  it('makes the first card the module of a group, and Undo sends the rows back whole', async () => {
    vi.mocked(fetchTips).mockResolvedValue([group]);
    // Fields this client does not know, as the API may answer them.
    const rows = [{ ...before('g1'), finishLines: ['a'] }, { ...before('g2'), parentId: null, afterIds: ['g1'] }];
    vi.mocked(answerTip).mockResolvedValue({ changed: rows });
    await open([goal(1), goal(2)]);
    await userEvent.click(await screen.findByRole('button', { name: 'Go through them', hidden: true }));
    const items = screen.getByRole('list', { name: 'Items', hidden: true });
    expect(within(items).getAllByRole('listitem', { hidden: true })[0]).toHaveTextContent('The module');
    expect(within(items).getAllByRole('listitem', { hidden: true })[1]).not.toHaveTextContent('The module');
    await userEvent.click(screen.getByRole('button', { name: 'Make one module', hidden: true }));
    expect(await screen.findByText('Made one module. No more tips')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Undo', hidden: true }));
    await waitFor(() => expect(restoreGoals).toHaveBeenCalledWith('o1', 'p1', rows));
  });

  it('shows the new title of a group as the module and the cards as its steps', async () => {
    vi.mocked(fetchTips).mockResolvedValue([{ ...group, parts: ['Whole news page'] }]);
    await open([goal(1), goal(2)]);
    await userEvent.click(await screen.findByRole('button', { name: 'Go through them', hidden: true }));
    expect(screen.getByRole('list', { name: 'The module', hidden: true })).toHaveTextContent('Whole news page');
    const steps = screen.getByRole('list', { name: 'Its steps', hidden: true });
    expect(within(steps).getAllByRole('listitem', { hidden: true })).toHaveLength(2);
    expect(steps).not.toHaveTextContent('The module');
  });

  it('goes through the tips; a left one is sent only after its Undo is gone', async () => {
    const tip = (id: string, ask: string) => ({ id, projectId: 'p1', kind: 'drop' as const, goalIds: ['g1'], ask, why: 'Old' });
    vi.mocked(fetchTips).mockResolvedValue([tip('t1', 'Drop this one?'), tip('t2', 'Still drop it?')]);
    vi.mocked(answerTip).mockResolvedValue({ changed: [] });
    await open([goal(1)]);
    await userEvent.click(await screen.findByRole('button', { name: 'Go through them', hidden: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Leave it', hidden: true }));
    expect(screen.getByText('2 of 2')).toBeInTheDocument();
    expect(answerTip).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Drop it', hidden: true }));
    expect(vi.mocked(answerTip).mock.calls.map((call) => [call[2], call[3]])).toEqual([
      ['t1', 'leave'],
      ['t2', 'accept'],
    ]);
  });
});
