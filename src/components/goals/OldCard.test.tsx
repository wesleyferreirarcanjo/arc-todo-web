import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Goal } from '../../lib/api/goals';
import { ApiError } from '../../lib/api/client';
import { OldCard } from './OldCard';

const fake = vi.hoisted(() => ({
  tasks: {} as Record<string, any>,
  comments: [] as any[],
  history: [] as any[],
  evidence: [] as any[],
  logs: [] as any[],
  fetchTask: vi.fn(),
  download: vi.fn(),
  post: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('../../lib/api/todos', () => ({
  fetchProjectTask: fake.fetchTask,
  fetchTaskComments: async () => fake.comments,
  fetchTaskHistory: async () => fake.history,
  fetchTaskEvidence: async () => fake.evidence,
  fetchTaskLogs: async () => fake.logs,
  downloadTaskEvidence: fake.download,
  downloadTaskLog: vi.fn(),
  createTaskComment: fake.post,
}));

const goal = (cameFromCard: boolean, jobs: unknown[] = []) =>
  ({ id: 'g', displayId: 'arc-1', projectId: 'p', jobs, old: { cameFromCard } }) as unknown as Goal;

const task = (over: Record<string, unknown> = {}) => ({
  id: 'g', title: 'Old', description: null, businessDescription: 'Why it was needed', planCodeDescription: null,
  testDescription: '## O que verificar\n- Save offline\n- Two tabs\n- Never tried',
  qaChecklistState: { checkedItemIds: ['item-0'], buggedItemIds: ['item-1'], buggedItemNotes: { 'item-1': ['Saved twice'] } },
  criticity: 'high', dueDate: null, category: 'other', metadata: {},
  createdAt: '2026-12-02T10:00:00Z', updatedAt: '2026-12-04T10:00:00Z',
  ...over,
});

const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))));
const open = async (name: RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await settle();
};

beforeEach(() => {
  fake.fetchTask.mockImplementation(async (_o: string, _p: string, id: string) => fake.tasks[id]);
  fake.tasks = { g: task() };
  fake.comments = [];
  fake.history = [];
  fake.evidence = [];
  fake.logs = [];
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('shows no old part for a goal made in the new system, and keeps comments open', async () => {
  fake.post.mockResolvedValue({ id: 'c', body: 'Hello', createdById: 'me', createdAt: 'x', updatedAt: 'x' });
  render(<OldCard goal={goal(false)} orgId="o" />);
  expect(screen.queryByText('From the old card')).toBeNull();

  await open(/Comments/);
  fireEvent.change(screen.getByLabelText('Add comment'), { target: { value: 'Hello' } });
  fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));
  await settle();
  expect(fake.post).toHaveBeenCalledWith('o', 'p', 'g', { body: 'Hello' });
  expect(screen.getByRole('button', { name: /Comments 1/ })).toBeTruthy();
  expect(fake.fetchTask).not.toHaveBeenCalled();
});

it('loads on opening and leaves out the parts without content', async () => {
  render(<OldCard goal={goal(true)} orgId="o" />);
  expect(fake.fetchTask).not.toHaveBeenCalled();

  await open(/From the old card/);
  for (const name of [/Overview/, /Test steps 3/, /Comments 0/, /History 0/]) {
    expect(screen.getByRole('button', { name })).toBeTruthy();
  }
  for (const name of [/Plan/, /Pictures and videos/, /Log files/, /Small cards/]) {
    expect(screen.queryByRole('button', { name })).toBeNull();
  }
  await open(/Overview/);
  expect(screen.getByText('Why it was needed')).toBeTruthy();
  expect(screen.getByText(/High priority/)).toBeTruthy();
});

it('shows ticks and bug notes as the checklist state has them', async () => {
  render(<OldCard goal={goal(true)} orgId="o" />);
  await open(/From the old card/);
  await open(/Test steps/);
  const [ticked, bugged, untouched] = screen.getAllByRole('listitem');
  expect(ticked.getAttribute('data-state')).toBe('passed');
  expect(bugged.getAttribute('data-state')).toBe('bug');
  expect(bugged.textContent).toContain('Bug: Saved twice');
  expect(untouched.getAttribute('data-state')).toBe('open');
});

it('says so when a picture is no longer kept', async () => {
  fake.evidence = [{ id: 'e', originalFilename: 'before.png', mimeType: 'image/png', sizeBytes: 10, checklistItemId: null }];
  fake.download.mockRejectedValue(new ApiError('Not found', 404));
  render(<OldCard goal={goal(true)} orgId="o" />);
  await open(/From the old card/);
  await open(/Pictures and videos 1/);
  expect(screen.getByText('Picture no longer kept')).toBeTruthy();
  expect(screen.queryByRole('img', { name: 'before.png' })).toBeNull();
});

it('keeps each old small card reachable with its number and content', async () => {
  fake.tasks.j = task({ id: 'j', businessDescription: 'Small card text', testDescription: null });
  render(<OldCard goal={goal(true, [{ id: 'j', displayId: 'arc-2', title: 'Keep the text', state: 'done' }])} orgId="o" />);
  await open(/From the old card/);
  await open(/Small cards 1/);
  await open(/Keep the text arc-2/);
  // The goal's own Overview comes first, the small card's after it.
  fireEvent.click(screen.getAllByRole('button', { name: /Overview/ })[1]);
  await settle();
  expect(screen.getByText('Small card text')).toBeTruthy();
});
