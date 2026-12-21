import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest, ApiError } from '../../lib/api/client';
import type { WorkflowRevision } from '../../lib/workflows/library';
import { ListPanel } from './Panel';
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
const renderList = () =>
  render(<MemoryRouter><ListPanel projectId="forma" selectWorkflow={vi.fn()} /></MemoryRouter>);

it('separates never-run workflows from failures', async () => {
  request.mockResolvedValue({
    summaries: [{ workflowId: 'guest', revision: 4, module: 'Checkout', name: 'Guest checkout' }],
    moduleCounts: [],
    nextCursor: null,
  });
  renderList();
  expect(await screen.findByText('Not run')).toBeTruthy();
  expect(screen.getByRole('heading', { name: /Not run yet/ })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: /Needs attention/ })).toBeNull();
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

it('appends the next page once, and a new search starts from the first page', async () => {
  const guest = { workflowId: 'guest', revision: 4, module: 'Checkout', name: 'Guest checkout' };
  const zip = { ...guest, workflowId: 'zip', name: 'ZIP validation' };
  request.mockImplementation(async (path) => {
    const next = path.includes('cursor=second');
    return {
      summaries: next ? [guest, zip] : [guest],
      moduleCounts: [],
      nextCursor: next ? null : 'second',
    };
  });
  renderList();
  fireEvent.change(screen.getByLabelText('Search workflows'), { target: { value: 'Checkout' } });
  fireEvent.click(await screen.findByText('Show more'));
  expect(await screen.findByText('ZIP validation')).toBeTruthy();
  expect(screen.getByText('Guest checkout')).toBeTruthy();
  expect(screen.queryByText('Show more')).toBeNull();
  expect(screen.getByDisplayValue('Checkout')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Search workflows'), { target: { value: 'Guest' } });
  expect(await screen.findByText('Show more')).toBeTruthy();
  expect(request.mock.calls.at(-1)?.[0]).not.toContain('cursor=');
});
