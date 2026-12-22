import { cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from '../../lib/api/client';
import { panelFor } from '../../pages/ProjectWorkflowsPage';
import type { WorkflowRevision } from '../../lib/workflows/library';
import { StepPanel, useSummaries, WorkflowHead } from './Panel';

vi.mock('../../lib/api/client', async (original) => ({
  ...(await original<object>()),
  apiRequest: vi.fn(),
}));
afterEach(cleanup);

it('maps every saved view to one panel state', () => {
  expect(panelFor('map', null)).toBe('list');
  expect(panelFor('library', 'w1')).toBe('list');
  expect(panelFor('map', 'w1')).toBe('path');
  expect(panelFor('workflow', 'w1')).toBe('path');
  expect(panelFor('impact', 'w1')).toBe('path');
  expect(panelFor('live', 'w1')).toBe('run');
  expect(panelFor('findings', null)).toBe('failure');
  expect(panelFor('offline', 'w1')).toBe('offline');
  expect(panelFor('unknown', null)).toBe('list');
});

const revision = {
  id: 'r', projectId: 'forma', workflowId: 'guest', revision: 4, createdAt: '', authorId: null,
  draft: {
    journey: 'Guest checkout', module: 'Checkout', entry: 'bag', screens: [], edges: [],
    steps: [
      { id: 'bag', action: 'navigate', target: 'https://shop.test/bag', screenId: 'bag', preconditions: [], outcome: { expected: ['Your bag'], forbidden: ['Server error'], deadlineMs: 1 } },
      { id: 'pay', action: 'click', target: 'Pay', screenId: 'pay', preconditions: [], outcome: { expected: ['Card number'], forbidden: [], deadlineMs: 1 } },
      { id: 'done', action: 'pass', target: 'Paid', screenId: 'pay', preconditions: [], outcome: { expected: [], forbidden: [], deadlineMs: 1 } },
    ],
  },
} as unknown as WorkflowRevision;
const group = { workflowId: 'guest', title: 'Guest checkout', revision: 4, module: 'Checkout', entryId: 'bag' };

it('heads a workflow with its size, last result and actions', async () => {
  const actions = { onRun: vi.fn(), onOffline: vi.fn(), onOpenRun: vi.fn(), onClose: vi.fn() };
  const summary = { workflowId: 'guest', revisionId: 'r', revision: 4, publishedRevision: null, name: 'Guest checkout', module: 'Checkout', lastResult: 'failed' as const, lastRunId: 'run-4' };
  render(<WorkflowHead {...actions} group={group} revision={revision} summary={summary} />);
  expect(screen.getByText('2 steps, revision 4, failed')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Run workflow' }));
  await userEvent.click(screen.getByRole('button', { name: 'View result' }));
  expect(actions.onRun).toHaveBeenCalledOnce();
  expect(actions.onOpenRun).toHaveBeenCalledWith('run-4', true);
});

it('shows the checks of a step and where else its screen is used', async () => {
  const onStep = vi.fn(), onOpen = vi.fn();
  const other = { ...group, workflowId: 'gift', title: 'Send a gift', revision: 1 };
  const map = { groups: [group, other], edges: [], states: [{ id: 's', screenId: 'bag', title: 'Bag', coverage: 'untested' as const,
    members: [{ workflowId: 'guest', screenId: 'bag', stepIds: ['bag'] }, { workflowId: 'gift', screenId: 'bag', stepIds: ['g1'] }] }] };
  render(<StepPanel revision={revision} map={map} onStep={onStep} onOpen={onOpen} onDetails={vi.fn()} onSaved={vi.fn()} onReload={vi.fn()} />);
  expect(screen.getByRole('heading', { name: '1. Open /bag' })).toBeInTheDocument();
  expect(screen.getByText('Your bag')).toBeInTheDocument();
  expect(screen.getByText('Server error')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Next step' }));
  expect(onStep).toHaveBeenCalledWith('pay');
  await userEvent.click(screen.getByRole('button', { name: /^Send a gift/ }));
  expect(onOpen).toHaveBeenCalledWith('gift', 1, 'g1');
  await userEvent.click(screen.getByRole('button', { name: 'Edit step' }));
  expect(screen.getByLabelText('Target')).toBeInTheDocument();
});

it('reads every page of results', async () => {
  const row = (workflowId: string) => ({ workflowId, revision: 1, name: workflowId, module: '' });
  vi.mocked(apiRequest).mockImplementation(async (path: string) => path.includes('cursor=second')
    ? { summaries: [row('b')], moduleCounts: [], nextCursor: null } : { summaries: [row('a')], moduleCounts: [], nextCursor: 'second' });
  const { result } = renderHook(() => useSummaries('forma', 0));
  await waitFor(() => expect([...result.current.rows.keys()]).toEqual(['a', 'b']));
});
