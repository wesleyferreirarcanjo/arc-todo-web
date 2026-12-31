import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchGoal, fetchGoals, fetchGoalSystems, type Goal, type GoalCard, type GoalProjectSummary } from '../../lib/api/goals';
import { patchGoal, saveGoals } from '../../lib/api/goalWindow';
import * as api from '../../lib/api/plan';
import { PlanPage } from './PlanPage';

vi.mock('../../lib/api/goals', () => ({ fetchGoal: vi.fn(), fetchGoals: vi.fn(), fetchGoalSystems: vi.fn() }));
vi.mock('../../hooks/useBoardGoals', () => ({ forgetGoalSystems: vi.fn() }));
vi.mock('../../lib/api/plan', () => ({
  createFeature: vi.fn(), fetchRules: vi.fn(), answerNeed: vi.fn(), undoNeed: vi.fn(), answerAll: vi.fn(), fetchPlanText: vi.fn(),
}));
vi.mock('../../lib/api/goalWindow', () => ({ patchGoal: vi.fn(), saveGoals: vi.fn() }));

const project = { organizationId: 'o', projectId: 'p', name: 'Post', acronym: 'pos', blocks: [] } as unknown as GoalProjectSummary;

const card = (id: string, featureId: string, stage: GoalCard['stage'], waitsFor: string[] = []) =>
  ({ id, displayId: `#pos-${id}`, title: `Goal ${id}`, featureId, stage, waitsFor }) as GoalCard;

const need = (id: string, question: string, answered?: string) => ({
  id, kind: 'decide', state: answered ? 'answered' : 'open', answer: answered ? { optionId: answered } : null,
  body: {
    question, why: 'Because', recommended: 'a', rule: '{answer}',
    options: [{ id: 'a', label: `${id} yes`, good: 'fast', bad: 'risk' }, { id: 'b', label: `${id} no`, good: 'safe', bad: 'slow' }],
  },
});

const cards = [card('1', 'side', 'discuss', ['#pos-9']), card('2', 'shared', 'discuss'), card('9', 'other', 'done')];
let needs: Record<string, ReturnType<typeof need>[]>;

const go = vi.fn();
const open = () => render(<PlanPage project={project} systemId="sys" go={go} />);

beforeEach(() => {
  vi.clearAllMocks();
  needs = { '1': [need('n1', 'Drag?'), need('n2', 'Repeat?', 'b')], '2': [need('n3', 'Week?')] };
  vi.mocked(fetchGoalSystems).mockResolvedValue([
    { id: 'sys', name: 'Calendar' },
    { id: 'side', name: 'Move by drag', parentId: 'sys' },
    { id: 'shared', name: 'Calendar days', parentId: 'sys', shared: true },
  ]);
  vi.mocked(fetchGoals).mockResolvedValue({ items: cards, next: null });
  vi.mocked(fetchGoal).mockImplementation(async (_o, _p, id) => ({ ...cards.find((c) => c.id === id)!, needs: needs[id] }) as unknown as Goal);
  vi.mocked(api.fetchRules).mockResolvedValue([
    { id: 'r', systemId: 'sys', text: 'The week starts on Monday', active: true },
    { id: 'x', systemId: 'sys', text: 'Switched off', active: false },
  ] as never);
  vi.mocked(api.answerNeed).mockImplementation(async (_o, _p, _g, id, optionId) => {
    for (const list of Object.values(needs)) {
      for (const n of list) if (n.id === id) Object.assign(n, { state: 'answered', answer: { optionId } });
    }
  });
  vi.mocked(api.undoNeed).mockImplementation(async (_o, _p, _g, id) => {
    for (const list of Object.values(needs)) {
      for (const n of list) if (n.id === id) Object.assign(n, { state: 'open', answer: null });
    }
  });
  vi.mocked(api.answerAll).mockImplementation(async () => {
    const needIds: string[] = [];
    for (const n of Object.values(needs).flat()) {
      if (n.state === 'open') {
        needIds.push(n.id);
        Object.assign(n, { state: 'answered', answer: { optionId: 'a' } });
      }
    }
    return { needIds };
  });
  vi.mocked(patchGoal).mockResolvedValue({});
});
afterEach(cleanup);

const radio = (name: string) => screen.getByRole('radio', { name: new RegExp(`^${name}`) });
const count = (text: string) => waitFor(() => expect(screen.getByText(text)).toBeInTheDocument());

describe('PlanPage', () => {
  it('puts the shared part first and shows the active rules', async () => {
    open();
    const path = await screen.findByRole('group', { name: 'Build order' });
    expect(within(path).getAllByRole('listitem').map((li) => li.querySelector('strong')!.textContent)).toEqual([
      'Calendar days',
      'Move by drag',
    ]);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Calendar days',
      'Move by drag',
      'Rules of Calendar',
    ]);
    expect(screen.getByText('The week starts on Monday')).toBeInTheDocument();
    expect(screen.queryByText('Switched off')).not.toBeInTheDocument();
  });

  it('counts answers, keeps Move to Ready off with a reason, and takes an answer back before a new one', async () => {
    open();
    await count('1 of 3 answered');
    expect(screen.queryByRole('button', { name: 'Move to Ready' })).not.toBeInTheDocument();
    expect(screen.getByText('2 to answer before Ready')).toBeInTheDocument();

    await userEvent.click(radio('n2 yes'));
    await waitFor(() => expect(api.answerNeed).toHaveBeenCalledWith('o', 'p', '1', 'n2', 'a'));
    expect(api.undoNeed).toHaveBeenCalledWith('o', 'p', '1', 'n2');
    expect(radio('n2 yes')).toBeChecked();
  });

  it('drops a choice that could not be saved', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => undefined);
    vi.mocked(api.answerNeed).mockRejectedValueOnce(new Error('An agent already works with this answer.'));
    open();
    await count('1 of 3 answered');
    await userEvent.click(radio('n1 yes'));
    expect(await screen.findByText('An agent already works with this answer.')).toBeInTheDocument();
    await waitFor(() => expect(radio('n1 yes')).not.toBeChecked());
  });

  it('Undo after "Take all" brings back only what it took', async () => {
    open();
    await count('1 of 3 answered');
    await userEvent.click(screen.getByRole('button', { name: 'Take all recommendations' }));
    await count('3 of 3 answered');
    expect(screen.getByRole('button', { name: 'Move to Ready' })).toBeInTheDocument();

    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await count('1 of 3 answered');
    await waitFor(() => expect(api.undoNeed).toHaveBeenCalledTimes(2));
    expect(vi.mocked(api.undoNeed).mock.calls.map((c) => `${c[2]}/${c[3]}`).sort()).toEqual(['1/n1', '2/n3']);
    expect(radio('n2 no')).toBeChecked();
  });

  it('moves the shared part first and makes the others wait for it', async () => {
    open();
    await count('1 of 3 answered');
    await userEvent.click(screen.getByRole('button', { name: 'Take all recommendations' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Move to Ready' }));
    await waitFor(() => expect(go).toHaveBeenCalledWith({ view: 'board' }));
    expect(vi.mocked(patchGoal).mock.calls).toEqual([
      ['o', 'p', '2', { stage: 'ready' }],
      ['o', 'p', '1', { stage: 'ready', after: ['9', '2'] }],
    ]);
  });

  it('adds one feature and one goal for each line, and refuses a repeated name', async () => {
    vi.mocked(api.createFeature).mockImplementation(async (_o, _p, _s, name) => ({ id: `f-${name}`, name }));
    vi.mocked(saveGoals).mockResolvedValue({ items: [] });
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Add features' }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    const field = within(dialog).getByRole('textbox', { hidden: true });
    const submit = within(dialog).getByRole('button', { name: 'Add features', hidden: true });

    await userEvent.type(field, 'Best hour{Enter}move BY drag');
    await userEvent.click(submit);
    expect(within(dialog).getByText('"move BY drag" is already a feature')).toBeInTheDocument();
    expect(api.createFeature).not.toHaveBeenCalled();

    await userEvent.clear(field);
    await userEvent.type(field, 'Best hour{Enter}{Enter}Weekly repeat');
    await userEvent.click(submit);
    await waitFor(() =>
      expect(saveGoals).toHaveBeenCalledWith('o', 'p', [
        { title: 'Best hour', systemId: 'sys', featureId: 'f-Best hour', stage: 'discuss' },
        { title: 'Weekly repeat', systemId: 'sys', featureId: 'f-Weekly repeat', stage: 'discuss' },
      ]),
    );
  });

  it('offers to add features when there is nothing to plan', async () => {
    vi.mocked(fetchGoals).mockResolvedValue({ items: [], next: null });
    open();
    expect(await screen.findByText('Nothing to plan in Calendar')).toBeInTheDocument();
  });
});
