import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getVisibleStatusColumns, isSmartCopyStatus, TASK_STATUS_ORDER } from '../lib/tasks/taskStatus';
import { BoardStatusTabs } from './BoardStatusTabs';

import { getAdjacentStatus } from '../lib/tasks/adjacentStatus';
import { getColumnDroppableId, parseColumnStatus } from '../lib/board/useTaskBoardDnd';
import { filterTasksByQuickFilter } from '../lib/tasks/taskQuickFilter';
import type { Task } from '../types/todo';
import { apiRequest } from '../lib/api/client';
import {
  useVerificationBoards, VerificationBoards, VerificationControls,
  useCardVerification, VerificationDetails, usePlanDraft,
} from './BoardVerification';

beforeEach(() => { vi.stubEnv('VITE_VERIFICATION_REHEARSAL', '1'); });
afterEach(() => { vi.unstubAllEnvs(); });
afterEach(cleanup);

it('changes the board and mobile labels without changing keys or legacy actions', async () => {
  const classic = getVisibleStatusColumns([]);
  const columns = getVisibleStatusColumns([], true);
  expect(columns.map(c => c.status)).toEqual(TASK_STATUS_ORDER);
  expect(columns.map(c => c.label)).toEqual(['To Do', 'In Progress', 'Verification', 'Human Review', 'Done']);
  expect(getVisibleStatusColumns([])).toEqual(classic);
  expect(getVisibleStatusColumns(['qa_test'], true)).toEqual(columns.filter(c => c.status !== 'qa_test'));
  expect(TASK_STATUS_ORDER.filter(isSmartCopyStatus)).toEqual(['todo', 'in_progress']);
  const change = vi.fn();
  render(<BoardStatusTabs columns={columns} activeStatus="dev_test" counts={{ dev_test: 2 }} onChange={change} />);
  screen.getByRole('tab', { name: 'Verification, 2 tasks' }).focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(change).toHaveBeenCalledWith('qa_test');
});

vi.mock('../lib/api/client', () => ({ apiRequest: vi.fn() }));
const project = { id: 'p', organizationId: 'o', name: 'Sample project', acronym: 'syn',
  color: '', description: null, createdAt: '', updatedAt: '' };
const mixed = ['legacy', 'running', 'blocked', 'waiting-build', 'confirmed-failure', 'human-review', 'missing']
  .map(id => ({ id, projectId: 'p', status: 'dev_test', metadata: {}, createdById: id } as Task));
const initial = { mode: 'assisted', epoch: 4, stopped: false, available: true, affectedRunCount: 2 };
const request = vi.mocked(apiRequest);

function mockBoard() {
  const policy = { ...initial };
  request.mockReset().mockImplementation(async (path, options) => {
    if (options?.method === 'PUT') {
      const { mode, stopped } = options.body as typeof policy;
      Object.assign(policy, { mode, stopped, epoch: policy.epoch + 1 });
    }
    if (path.endsWith('/verification')) return { ...policy };
    const id = path.split('?')[0].split('/').pop();
    if (path.includes('/verification/')) return { ...policy, legacyFallback: id === 'legacy',
      progress: { state: id, planRevision: 'plan', runId: 'review' } };
    return {
      verificationPlan: { taskId: id, projectId: 'p', revision: 'plan', humanPrompts: [{ prompt: 'Check totals' }],
        outcomes: id === 'missing' ? [] : [{ id, expected: 'Total includes tax', checks: [] }] },
      verificationCoverage: { saved: true, revision: 'plan', complete: false, gaps: [{ reason: 'missing-check' }] },
    };
  });
}

function Detail({ task }: { task: Task }) {
  const card = useCardVerification(task, 'o');
  return card ? <VerificationDetails card={card} projectId="p" organizationId="o" /> : null;
}

function Board({ admin = true }) {
  const boards = useVerificationBoards([project]);
  return <VerificationBoards.Provider value={boards}>
    <VerificationControls project={project} tasks={mixed} admin={admin} />
    {mixed.map(t => <Detail key={t.id} task={t} />)}
  </VerificationBoards.Provider>;
}

it('distinguishes manual QA, shadow results and gaps, without moving or reordering work', async () => {
  mockBoard();
  const queue = mixed.map(t => t.id);
  render(<Board admin={false} />);
  await screen.findByText('Verification running');
  for (const label of ['Dev Test · Manual QA', 'Blocked · Review checks', 'Waiting for build',
    'Confirmed failure · Review evidence', 'Human Review · Check request', 'Missing coverage · Review plan'])
    expect(screen.getByText(label)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
  await userEvent.click(screen.getAllByRole('button', { name: /Review coverage/ })[0]);
  await waitFor(() => expect(screen.getByText('Gap · missing check')).toBeVisible());
  expect(screen.getByText('Review · Check totals')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Review run' })).toHaveAttribute('href',
    '/organizations/o/projects/p/workflows?view=live&run=review');
  expect(request.mock.calls.every(([url, opts]) => !opts?.method && !url.includes('queue'))).toBe(true);
  expect(getAdjacentStatus(mixed[0].status, 'next').status).toBe('qa_test');
  expect(parseColumnStatus(getColumnDroppableId('dev_test'))).toBe(mixed[1].status);
  expect(filterTasksByQuickFilter(mixed, 'mine', 'running')).toEqual([mixed[1]]);
  expect(mixed.map(t => t.id)).toEqual(queue);
});

it('confirms only this project and epoch, then restores manual QA on pause', async () => {
  mockBoard();
  render(<Board />);
  await userEvent.click(await screen.findByRole('button', { name: 'Stop' }));
  expect(screen.getByText('Stop verification in Sample project?')).toBeVisible();
  expect(screen.getByText(/2 active verification runs/)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Stop verification' }));
  await screen.findByText('Verification paused');
  expect(screen.queryByText('Verification running')).toBeNull();
  expect(request.mock.calls.filter(([, opts]) => opts?.method)).toEqual([
    ['/projects/p/qa-runs/verification', { method: 'PUT', signal: expect.any(AbortSignal), body: {
      requestId: expect.any(String), expectedEpoch: 4, stopped: true, mode: 'assisted',
    } }],
  ]);
  expect(mixed.every(t => t.status === 'dev_test')).toBe(true);
});

it('separates recovery conflicts and confirms only the selected decision', async () => {
  request.mockReset().mockResolvedValueOnce({
    safe: [{ id: 'decision', number: 1, status: 'dev_test', queues: 1 }],
    conflicts: [{ number: 2, reason: 'uncertain' }],
  }).mockResolvedValueOnce({ outcome: 'reversed' });
  render(<VerificationBoards.Provider value={{ p: { policy: { ...initial, stopped: true, pending: 1 } } }}>
    <VerificationControls project={project} tasks={mixed} admin />
  </VerificationBoards.Provider>);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Return to Classic' })).toBeVisible());
  await userEvent.click(screen.getByRole('button', { name: 'Preview reversal' }));
  await waitFor(() => expect(screen.getByText(/Check external effects/)).toBeVisible());
  expect(screen.queryByRole('button', { name: 'Restore #syn-2' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Restore #syn-1' }));
  expect(request).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole('button', { name: 'Confirm reversal' }));
  expect(request).toHaveBeenLastCalledWith('/projects/p/qa-runs/verification/recovery',
    expect.objectContaining({ body: { expectedEpoch: 4, decisionId: 'decision', confirm: true } }));
  await waitFor(() => expect(screen.getByText(/Task restored/)).toBeVisible());
});

it('fails closed offline and leaves task creation opt-in', async () => {
  mockBoard();
  function Draft() {
    const { fields, input, incomplete } = usePlanDraft(project);
    return <>{fields}<output data-testid="draft">{incomplete ? 'incomplete' : JSON.stringify(input)}</output></>;
  }
  render(<Draft />);
  await userEvent.click(await screen.findByRole('button', { name: 'Review options' }));
  expect(screen.getByTestId('draft')).toHaveTextContent('{}');
  for (const el of screen.getAllByRole('textbox')) fireEvent.change(el, { target: { value: 'test' } });
  expect(screen.getByTestId('draft')).toHaveTextContent('"verificationPlanVersion":1');
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  try {
    fireEvent(window, new Event('offline'));
    await waitFor(() => expect(screen.getByTestId('draft')).toHaveTextContent('incomplete'));
    await userEvent.click(screen.getByRole('button', { name: 'Clear plan' }));
    expect(screen.getByTestId('draft')).toHaveTextContent('{}');
  } finally {
    online.mockRestore();
  }
});

it('reviews only explicit selections, discards stale choices and leaves Classic unchanged', async () => {
  const preview = { revision: 'r1', eligible: [{ id: 'a', title: 'Old card',
    cases: [{ id: 'item-0', label: 'Check total', kind: 'human', reasons: ['Confirm wording'] }] }],
    excluded: [{ id: 'b', reason: 'not-relevant' }] };
  request.mockReset().mockResolvedValueOnce(preview).mockRejectedValueOnce({ status: 409 })
    .mockResolvedValueOnce({ ...preview, revision: 'r2' }).mockResolvedValueOnce({ reviewId: 'saved' });
  render(<VerificationBoards.Provider value={{ p: { policy: { ...initial, mode: 'classic', canPreviewUpgrade: true } } }}>
    <VerificationControls project={project} tasks={[]} admin={false} />
  </VerificationBoards.Provider>);
  await userEvent.click(screen.getByRole('button', { name: 'Preview upgrades' }));
  const checkbox = await screen.findByRole('checkbox', { name: 'Old card' });
  expect(checkbox).not.toBeChecked();
  await waitFor(() => expect(screen.getByText('Confirm wording')).toBeVisible());
  const save = () => screen.getByRole('button', { name: 'Save selection' });
  expect(save()).toBeDisabled();
  const download = screen.getByRole('link', { name: 'Export counts' }).getAttribute('href')!;
  expect(JSON.parse(decodeURIComponent(download.split(',')[1]))).toEqual({ eligible: 1, excluded: 1, selected: 0 });
  await userEvent.click(checkbox);
  await userEvent.click(save());
  await userEvent.click(await screen.findByRole('button', { name: 'Refresh preview' }));
  expect(await screen.findByRole('checkbox')).not.toBeChecked();
  await userEvent.click(screen.getByRole('checkbox'));
  await userEvent.click(save());
  expect(await screen.findByText('Selection saved')).toBeVisible();
  expect(request).toHaveBeenLastCalledWith('/projects/p/qa-runs/verification/preview',
    expect.objectContaining({ method: 'POST', body: { revision: 'r2', selected: ['a'] } }));
  expect(request).toHaveBeenCalledTimes(4);
});

it('previews, confirms and removes one rehearsal plan without changing mode', async () => {
  const preview = { revision: 'r', eligible: [{ id: 'a', title: 'Receipt total', cases: [] }], excluded: [] };
  const result = (state: string) => ({ cards: [{ id: 'a', enrollmentId: 'link', state }], excluded: [], conflicts: [] });
  request.mockReset().mockResolvedValueOnce(preview).mockResolvedValueOnce({ reviewId: 'saved' })
    .mockResolvedValueOnce(result('preview')).mockResolvedValueOnce(result('attached')).mockResolvedValueOnce(result('removed'));
  render(<VerificationBoards.Provider value={{ p: { policy: { ...initial, mode: 'classic', canPreviewUpgrade: true, rehearsal: true } } }}>
    <VerificationControls project={project} tasks={[]} admin={false} />
  </VerificationBoards.Provider>);
  const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
  await click('Preview upgrades');
  await userEvent.click(await screen.findByRole('checkbox'));
  await click('Preview changes');
  const url = '/projects/p/qa-runs/verification/enrollment';
  const body = { previewId: 'saved', expectedEpoch: 4 };
  expect(request).toHaveBeenLastCalledWith(url, expect.objectContaining({ body }));
  await click('Confirm selection');
  expect(request).toHaveBeenLastCalledWith(url, expect.objectContaining({ body: { ...body, confirm: true } }));
  await click('Undo Receipt total');
  expect(request).toHaveBeenLastCalledWith(url, expect.objectContaining({ body: { ...body, confirm: true, undo: 'link' } }));
  await waitFor(() => expect(screen.getByText(/Plan removed/)).toBeVisible());
  expect(request).toHaveBeenCalledTimes(5);
});

it('keeps Classic offline from verification even with cached board state', () => {
  vi.stubEnv('VITE_VERIFICATION_REHEARSAL', undefined);
  mockBoard();
  const { container } = render(<>
    <Board />
    <VerificationBoards.Provider value={{ p: { stale: true, policy: { ...initial, mode: 'assisted' } } }}>
      <VerificationControls project={project} tasks={mixed} admin />
      <Detail task={mixed[0]} />
    </VerificationBoards.Provider>
  </>);
  expect(request).not.toHaveBeenCalled();
  expect(container).toBeEmptyDOMElement();
});

it('shows local manual coverage only on eligible cards in a mixed production board', () => {
  vi.stubEnv('VITE_VERIFICATION_REHEARSAL', undefined);
  request.mockReset();
  const enabled = { ...project, assistedEnabled: true };
  const others = [
    { ...enabled, id: 'd08c1b0e-abe2-44c2-bf4c-0f5076a49a57' },
    { ...enabled, id: 'd91e47c8-3f18-4c0c-a2ef-4037c111e804' },
    { ...project, id: 'unknown' },
    { ...enabled, id: 'classic', assistedEnabled: false },
    { ...enabled, id: 'a', acronym: 'ARJ' },
    { ...enabled, id: 'f', acronym: 'fot' },
  ];
  const task = { ...mixed[0], assigneeId: 'owner', createdAt: '2026-12-28T12:00:00Z',
    updatedAt: '2026-12-30T02:59:59Z', testDescription: '- Save order\n- Confirm total',
    qaChecklistState: { checkedItemIds: ['item-0'], buggedItemIds: [] } } as Task;
  const excluded = [
    ...others.map(p => ({ projectId: p.id })), { parentTaskId: 'parent' }, { isBug: true },
    { metadata: { reviewOnly: true } }, { status: 'in_progress' }, { status: 'done' },
    { assigneeId: null }, { archivedAt: '2026-12-29T12:00:00Z' }, { updatedAt: 'invalid' },
    { updatedAt: '2026-12-30T03:00:00Z' }, { updatedAt: '2026-12-31T02:59:59Z' },
    { createdAt: '2026-12-30T13:00:00Z', updatedAt: '2026-12-31T03:00:00Z' },
  ];
  function Mixed() {
    const boards = useVerificationBoards([enabled, ...others]);
    return <VerificationBoards.Provider value={boards}>
      {excluded.map((patch, i) => <Detail key={i} task={{ ...task, ...patch } as Task} />)}
      <Detail task={task} />
      <Detail task={{ ...task, id: 'review', status: 'qa_test', updatedAt: '2026-12-31T03:00:00Z',
        qaChecklistState: { ...task.qaChecklistState!, buggedItemIds: ['item-0'] } }} />
      <Detail task={{ ...task, id: 'empty', testDescription: null }} />
    </VerificationBoards.Provider>;
  }
  render(<Mixed />);
  expect(screen.getAllByText('Automated coverage unverified')).toHaveLength(3);
  expect(screen.getByText('Manual checks · 1/2 checked')).toBeVisible();
  expect(screen.getByText('Next check · Confirm total')).toBeVisible();
  expect(screen.getByText('Human Review')).toBeVisible();
  expect(screen.getByText('Flagged · 1 · Save order')).toBeVisible();
  expect(screen.getByText('Manual checks · 0/2 checked')).toBeVisible();
  expect(screen.getByText(/Add checks as bullets/)).toBeVisible();
  expect(screen.getAllByRole('link', { name: 'Review workflows' })[0])
    .toHaveAttribute('href', '/organizations/o/projects/p/workflows');
  expect(request).not.toHaveBeenCalled();
});

it('sends only optional manual QA text and clears it across project switches', () => {
  vi.stubEnv('VITE_VERIFICATION_REHEARSAL', undefined);
  request.mockReset();
  function Draft({ id }: { id: string }) {
    const { fields, input } = usePlanDraft({ ...project, id, assistedEnabled: id !== 'classic' });
    return <>{fields}<output data-testid="draft">{JSON.stringify(input)}</output></>;
  }
  const view = render(<Draft id="p" />);
  expect(screen.getByTestId('draft')).toHaveTextContent('{}');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: ' - Confirm total ' } });
  expect(screen.getByTestId('draft')).toHaveTextContent('{"testDescription":"- Confirm total"}');
  const skip = screen.getByRole('checkbox', { name: 'No human review required' });
  fireEvent.click(skip);
  expect(screen.getByTestId('draft')).toHaveTextContent('{"testDescription":"[arc:human-review=none:v1]"}');
  expect(screen.getByRole('textbox')).toBeDisabled();
  fireEvent.click(skip);
  expect(screen.getByRole('textbox')).toHaveValue(' - Confirm total ');
  view.rerender(<Draft id="classic" />);
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.getByTestId('draft')).toHaveTextContent('{}');
  view.rerender(<Draft id="p" />);
  expect(screen.getByRole('textbox')).toHaveValue('');
  expect(request).not.toHaveBeenCalled();
});

it('distinguishes an explicit waiver from missing or fully checked human steps', () => {
  vi.stubEnv('VITE_VERIFICATION_REHEARSAL', undefined);
  request.mockReset();
  const descriptions = [' [arc:human-review=none:v1] ', 'No human review required.', '', '- Checked'];
  render(<VerificationBoards.Provider value={{ p: { assistedOrg: 'o', manualView: true } }}>
    {descriptions.map((testDescription, i) => <Detail key={i} task={{ ...mixed[i], testDescription,
      qaChecklistState: { checkedItemIds: ['item-0'] } as Task['qaChecklistState'] }} />)}
  </VerificationBoards.Provider>);
  expect(screen.getAllByText('No human review required')).toHaveLength(1);
  expect(screen.getAllByText(/Add checks as bullets/)).toHaveLength(2);
  expect(screen.getByText('Manual checks · 1/1 checked')).toBeVisible();
  expect(screen.getAllByText('Automated coverage unverified')).toHaveLength(4);
  expect(screen.queryByText(/arc:human-review/)).toBeNull();
  expect(request).not.toHaveBeenCalled();
});
