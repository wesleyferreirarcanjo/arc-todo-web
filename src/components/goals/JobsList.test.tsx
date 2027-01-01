import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { AgentRun } from '../../lib/api/agentRuns';
import type { Job } from '../../lib/api/goals';
import { JobsList } from './JobsList';

const step = (n: number, title: string, state: Job['state'], over: Partial<Job> = {}): Job => ({
  id: `j${n}`, displayId: `#arc-${n}`, title, state, steps: [], stepAt: null, ...over,
});
const runs = [
  { id: 'r2', agent_name: 'Claude', step: 'Writing' },
  { id: 'r3', agent_name: 'Codex', step: null },
] as AgentRun[];
const rows = (name: string) => within(screen.getByRole('list', { name })).getAllByRole('listitem').map((row) => row.textContent);

afterEach(cleanup);

it('lists finished, working now and next, and what each next step waits for', () => {
  render(
    <JobsList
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
  render(<JobsList runs={[]} jobs={[step(1, 'API', 'waiting')]} />);
  expect(screen.queryByText(/planned|Waits for/)).toBeNull();
  expect(rows('Next')).toEqual(['API#arc-1']);
});
