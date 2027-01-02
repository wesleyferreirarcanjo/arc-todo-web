import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { AgentRun } from '../../lib/api/agentRuns';
import type { Job } from '../../lib/api/goals';
import { JobsList } from './JobsList';

const api = vi.hoisted(() => ({
  fetchTaskComments: vi.fn(async () => [
    { id: 'c', body: 'Keep the old order', createdById: 'x', createdByUsername: 'Ana', createdAt: '2026-12-02T10:00:00Z', updatedAt: '2026-12-02T10:00:00Z' },
  ]),
  fetchTaskEvidence: vi.fn(async () => [{ id: 'e', mimeType: 'application/pdf', originalFilename: 'plan.pdf', checklistItemId: null }]),
}));
vi.mock('../../lib/api/todos', () => api);
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));

const step = (n: number, title: string, state: Job['state'], over: Partial<Job> = {}): Job => ({
  id: `j${n}`, displayId: `#arc-${n}`, title, state, steps: [], stepAt: null, ...over,
});
const runs = [
  { id: 'r2', agent_name: 'Claude', step: 'Writing' },
  { id: 'r3', agent_name: 'Codex', step: null },
] as AgentRun[];
const rows = (name: string) => within(screen.getByRole('list', { name })).getAllByRole('listitem').map((row) => row.textContent);

const Steps = (props: Omit<ComponentProps<typeof JobsList>, 'orgId' | 'projectId'>) => (
  <JobsList orgId="o" projectId="p" {...props} />
);
const card = {
  objective: 'Read the news', limits: ['No email'], overview: 'People miss releases', plan: null, testSteps: '- Open News',
  hasComments: true, hasEvidence: true,
};
const press = async (element: HTMLElement) =>
  act(async () => {
    fireEvent.click(element);
    await new Promise((done) => setTimeout(done, 0));
  });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('shows the texts of a grouped card when opened, and reads comments and pictures only when asked', async () => {
  render(<Steps runs={[]} jobs={[step(1, 'News', 'waiting', { card }), step(2, 'Push', 'waiting')]} />);
  expect(screen.getAllByRole('button', { name: /From the card/ })).toHaveLength(1);
  expect(screen.queryByText('Read the news')).toBeNull();
  await press(screen.getByRole('button', { name: /From the card/ }));
  for (const text of ['Objective', 'Read the news', 'No email', 'People miss releases', 'Open News']) {
    expect(screen.getByText(text)).toBeInTheDocument();
  }
  expect(screen.queryByRole('heading', { name: 'Plan' })).toBeNull();
  expect(api.fetchTaskComments).not.toHaveBeenCalled();
  expect(api.fetchTaskEvidence).not.toHaveBeenCalled();
  await press(screen.getByRole('button', { name: /^Comments/ }));
  expect(api.fetchTaskComments).toHaveBeenCalledWith('o', 'p', 'j1');
  expect(screen.getByText('Keep the old order')).toBeInTheDocument();
  await press(screen.getByRole('button', { name: /Pictures and videos/ }));
  expect(api.fetchTaskEvidence).toHaveBeenCalledWith('o', 'p', 'j1');
  expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument();
});

it('opens the card of the step the address names, and keeps it open when the step moves on', () => {
  const jobs = (state: Job['state']) => [step(1, 'News', state, { card: { ...card, hasComments: false, hasEvidence: false } })];
  const view = render(<Steps runs={[]} marked="j1" jobs={jobs('waiting')} />);
  expect(screen.getByText('Read the news')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Comments|Pictures/ })).toBeNull();
  view.rerender(<Steps runs={[]} marked="j1" jobs={jobs('working')} />);
  expect(screen.getByRole('button', { name: /From the card/ })).toHaveAttribute('aria-expanded', 'true');
});

it('lists finished, working now and next, and what each next step waits for', () => {
  render(
    <Steps
      agents={3}
      runs={runs}
      jobs={[
        step(4, 'Join', 'waiting', { waitsFor: ['#arc-2', '#arc-3'] }),
        step(2, 'Web', 'working', { runId: 'r2' }),
        step(1, 'API', 'done'),
        step(3, 'Tools', 'working', { runId: 'r3' }),
        step(5, 'Guide', 'waiting', { waitsFor: [] }),
      ]}
    />,
  );
  expect(screen.getByRole('heading', { name: 'Steps' })).toBeInTheDocument();
  expect(screen.getByText('3 agents planned')).toBeInTheDocument();
  expect(rows('Finished')).toEqual(['API#arc-1']);
  expect(rows('Working now')).toEqual(['WebClaude: Writing · #arc-2', 'ToolsCodex: working · #arc-3']);
  expect(rows('Next')).toEqual(['JoinWaits for Web, Tools · #arc-4', 'Guide#arc-5']);
});

it('says nothing about agents or waiting when the API does not send them', () => {
  render(<Steps runs={[]} jobs={[step(1, 'API', 'waiting')]} />);
  expect(screen.queryByText(/planned|Waits for/)).toBeNull();
  expect(rows('Next')).toEqual(['API#arc-1']);
});

it('says which goal is changing the rule a step needs', () => {
  render(<Steps runs={[]} jobs={[step(1, 'Receipt', 'waiting', { ruleWait: { rule: 'BR-PAY-3', goal: '#arc-9' } })]} />);
  expect(rows('Next')).toEqual(['ReceiptWaits: #arc-9 is changing BR-PAY-3 · #arc-1']);
});
