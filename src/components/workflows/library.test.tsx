import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Explorer } from './Explorer';
import { afterEach, expect, it, vi } from 'vitest';
import { apiDownload, apiRequest, ApiError } from '../../lib/api/client';
import type { WorkflowRevision } from '../../lib/workflows/library';
import { Library } from './Library';
import { StepSettings } from './StepSettings';

vi.mock('../../lib/api/client', async (original) => ({
  ...(await original<object>()),
  apiRequest: vi.fn(),
  apiDownload: vi.fn(),
}));
const request = vi.mocked(apiRequest);
afterEach(() => {
  cleanup();
  request.mockReset();
});
const revision = {
  projectId: 'forma',
  workflowId: 'guest',
  revision: 4,
  draft: {
    journey: 'Guest checkout',
    screens: [{ id: 'Delivery', description: 'Delivery address' }],
    steps: [
      {
        id: 'pay',
        screenId: 'Delivery',
        target: 'Continue to payment',
        preconditions: [],
        outcome: {
          expected: ['Payment opens'],
          forbidden: ['Order placed'],
          deadlineMs: 3000,
        },
      },
    ],
    edges: [],
  },
} as unknown as WorkflowRevision;

it('loads a masked run frame for a screen without an authored thumbnail', async () => {
  const visit = { runId: 'run', stepId: 'pay', action: 'navigate', before: 'blank', after: 'frame' };
  request.mockImplementation(async path => {
    if (path.includes('/map?')) return { states: [{ screenId: 'Delivery', visits: [visit] }] };
    if (path.includes('/revisions/')) return revision;
    return { summaries: [{ workflowId: 'guest', revision: 4, name: 'Guest checkout', lastRunId: 'run' }], moduleCounts: [] };
  });
  vi.mocked(apiDownload).mockResolvedValueOnce({ blob: new Blob([], { type: 'image/png' }), filename: 'frame.png' });
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL() { return 'blob:masked'; }
    static revokeObjectURL = vi.fn();
  });
  try {
    render(<Library projectId="forma" projectName="Forma" selectWorkflow={vi.fn()} />);
    expect((await screen.findByRole('presentation')).getAttribute('src')).toBe('blob:masked');
    expect(apiDownload).toHaveBeenCalledWith('/projects/forma/qa-runs/run/artifacts/frame', expect.any(AbortSignal));
  } finally {
    cleanup();
    vi.unstubAllGlobals();
  }
});

it('keeps search and returns focus to the open path', async () => {
  const selectWorkflow = vi.fn();
  const props = { projectId: 'forma', projectName: 'Forma', selectWorkflow };
  const page = {
    summaries: [
      {
        workflowId: 'guest',
        revision: 4,
        module: 'Checkout',
        name: 'Guest checkout',
        lastResult: 'failed',
      },
    ],
    moduleCounts: [{ module: 'Checkout', count: 1 }],
    nextCursor: null,
  };
  request.mockImplementation(async (path) =>
    path.includes('/revisions/') ? revision : page,
  );
  const view = render(<Library {...props} />);
  fireEvent.change(screen.getByLabelText('Search workflows'), {
    target: { value: 'Guest' },
  });
  const open = await screen.findByRole('button', {
    name: /Open Guest checkout/,
  });
  expect(screen.getByText('Failed')).toBeTruthy();
  fireEvent.click(open);
  expect(selectWorkflow).toHaveBeenCalledWith('guest', 4);
  view.rerender(<Library {...props} active={false} />);
  view.rerender(<Library {...props} />);
  expect(document.activeElement).toBe(open);
  expect(screen.getByDisplayValue('Guest')).toBeTruthy();
});

it('shows never-run workflows as Not run and filters by last result', async () => {
  const page = {
    summaries: [{ workflowId: 'guest', revision: 4, module: 'Checkout', name: 'Guest checkout' }],
    moduleCounts: [{ module: 'Checkout', count: 1 }],
    nextCursor: null,
  };
  request.mockImplementation(async (path) =>
    path.includes('/revisions/') ? revision : page,
  );
  render(<Library projectId="forma" projectName="Forma" selectWorkflow={vi.fn()} />);
  expect(await screen.findByText('Not run')).toBeTruthy();
  expect(screen.getByText('Last result')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Result' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Failed' }));
  await vi.waitFor(() =>
    expect(request.mock.calls.some(([path]) => path.includes('result=failed'))).toBe(true),
  );
});

it('pins edits to the original revision and keeps typed values on a stale write', async () => {
  const onCancel = vi.fn(),
    onSaved = vi.fn();
  const props = {
    revision,
    stepId: 'pay',
    onCancel,
    onSaved,
    onReload: vi.fn(),
  };
  const view = render(<StepSettings {...props} />);
  fireEvent.change(screen.getByLabelText('Target'), {
    target: { value: 'Continue' },
  });
  fireEvent.click(screen.getByText('Cancel'));
  expect(onCancel).toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
  view.unmount();
  render(<StepSettings {...props} />);
  expect(screen.getByDisplayValue('Continue to payment')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Target'), {
    target: { value: 'Next' },
  });
  request.mockRejectedValueOnce(new ApiError('Conflict', 409));
  fireEvent.click(screen.getByLabelText('Expect failure at pay'));
  fireEvent.change(screen.getByLabelText('Expected failure status'), {
    target: { value: '500' },
  });
  fireEvent.click(screen.getByText('Save draft'));
  expect(await screen.findByText('Reload')).toBeTruthy();
  expect(screen.getByDisplayValue('Next')).toBeTruthy();
  expect(request).toHaveBeenCalledWith(
    '/projects/forma/workflows/guest/revisions',
    expect.objectContaining({
      body: expect.objectContaining({
        baseRevision: 4,
        draft: expect.objectContaining({
          expectedFailure: { stepId: 'pay', errorCode: 'api-check', observedValue: '500' },
          steps: [expect.objectContaining({ target: 'Next' })],
        }),
      }),
    }),
  );
  expect(onSaved).not.toHaveBeenCalled();
});

it('opens the selected explorer journey and its module with the keyboard', async () => {
  const user = userEvent.setup();
  const selectWorkflow = vi.fn();
  const openLibrary = vi.fn();
  request.mockResolvedValue({
    summaries: [{ workflowId: 'guest', revision: 4, module: 'Checkout', name: 'Guest checkout' }],
    moduleCounts: [{ module: 'Checkout', count: 142 }],
    nextCursor: 'next',
  });
  render(<Explorer projectId="forma" projectName="Forma" selectedId="guest"
    selectWorkflow={selectWorkflow} openLibrary={openLibrary} onHide={vi.fn()} />);
  const journey = await screen.findByRole('button', { name: /Guest checkout/, current: true });
  journey.focus();
  await user.keyboard('{Enter}');
  expect(selectWorkflow).toHaveBeenCalledWith('guest', 4);
  await user.tab();
  await user.keyboard('{Enter}');
  expect(openLibrary).toHaveBeenCalledWith('Checkout');
});
it('appends the next page once and retains the search', async () => {
  const guest = { workflowId: 'guest', revision: 4, module: 'Checkout', name: 'Guest checkout' };
  const zip = { ...guest, workflowId: 'zip', name: 'ZIP validation' };
  request.mockImplementation(async (path) => {
    if (path.includes('/revisions/')) return revision;
    const next = path.includes('cursor=second');
    return {
      summaries: next ? [guest, zip] : [guest],
      moduleCounts: [{ module: 'Checkout', count: 2 }],
      nextCursor: next ? null : 'second',
    };
  });
  render(<Library projectId="forma" projectName="Forma" selectWorkflow={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Search workflows'), { target: { value: 'Checkout' } });
  fireEvent.click(await screen.findByText('Show more'));
  expect(await screen.findByText('ZIP validation')).toBeTruthy();
  expect(screen.getByText('Guest checkout')).toBeTruthy();
  expect(screen.queryByText('Show more')).toBeNull();
  expect(screen.getByDisplayValue('Checkout')).toBeTruthy();
});
