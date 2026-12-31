import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { AgentRun } from '../../lib/api/agentRuns';
import type { GoalCard } from '../../lib/api/goals';
import { AgentPanel } from './AgentPanel';

const send = vi.hoisted(() => vi.fn(async () => ({ id: 'm1' })));
vi.mock('../../lib/api/agentRuns', () => ({ sendAgentRunMessage: send }));
vi.mock('../../lib/api/goals', () => ({
  fetchGoal: async () => ({
    jobs: [{ id: 'j', title: 'Check the phone', state: 'working', steps: ['Open', 'Turn on', 'Prove'], stepAt: 0 }],
  }),
}));

const goal = { id: 'g1', projectId: 'p1' } as GoalCard;
const run = { id: 'r1', agent_name: 'Claude', owner_name: 'Ana', is_mine: true, step: 'Turn on', last_delivered_at: null } as AgentRun;

afterEach(() => {
  cleanup();
  send.mockClear();
});

async function show(over: Partial<AgentRun> = {}) {
  render(<AgentPanel goal={goal} run={{ ...run, ...over }} orgId="o1" />);
  await act(async () => {});
}

it('marks the current step, sends no empty text, and reads Stopping after Stop', async () => {
  await show();
  expect(screen.getByText('Turn on').closest('li')).toHaveAttribute('aria-current', 'step');

  await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Send to the agent' })));
  expect(send).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText('Tell it something'), { target: { value: ' Use blue ' } });
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Send to the agent' })));
  expect(send).toHaveBeenLastCalledWith('o1', 'p1', 'r1', 'redirect', 'Use blue');

  await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Stop' })));
  expect(send).toHaveBeenLastCalledWith('o1', 'p1', 'r1', 'stop', undefined);
  fireEvent.click(screen.getByRole('button', { name: 'Stopping' }));
  expect(send).toHaveBeenCalledTimes(2);
});

it('gives no Stop or Send to a person who does not own the run', async () => {
  await show({ id: 'r2', is_mine: false });
  expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
  expect(screen.queryByLabelText('Tell it something')).toBeNull();
  expect(screen.getByText('Running as Ana')).toBeInTheDocument();
});
