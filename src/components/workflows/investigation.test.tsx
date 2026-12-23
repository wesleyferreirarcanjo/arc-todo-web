import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { Investigation } from './Investigation';

it('keeps a changed warning, a hidden warning and a correct rejection distinct', async () => {
  const event = {
    runId: '41', stepId: 'Short ZIP', screenId: 'Delivery', action: 'click', intent: 'Continue to payment',
    seq: 1, status: 'pending-diagnosis', errors: ['text'], outcome: 'failed',
    title: 'ZIP warning changed', observed: 'The page now says “Enter a 5-digit ZIP code.” Payment stayed closed.',
    diagnosis: { findingId: 'changed', classification: 'unresolved', reason: 'investigate' },
    evaluation: { status: 'available', modelId: 'Clef', band: 'low' },
  };
  const events = [event, {
    ...event, seq: 2, status: 'failed', title: 'Hidden warning', observed: 'Warning hidden', errors: ['hidden'],
    diagnosis: { findingId: 'hidden', classification: 'product', reason: 'visibility' },
    evaluation: { status: 'available', modelId: 'Clef', band: 'high',
      answers: { probabilities: { visibility: 0.99 }, layout: 2, page: { choice: 'match' } } },
  }, { ...event, seq: 3, title: 'Correct rejection', outcome: 'passed', diagnosis: undefined }];
  const requests = vi.fn(async (url: string) => Response.json(url.endsWith('/snapshot')
    ? { state: { workflowId: 'w', revision: 3, revisionId: 'r' }, events }
    : url.endsWith('/findings') ? [] : url.endsWith('/route') ? { findingId: 'hidden', status: 'linked' }
    : { id: 'r', draft: { steps: [{ id: event.stepId, outcome: { expected: ['Show “Invalid ZIP code” and stay on Delivery.'] } }] } }));
  vi.stubGlobal('fetch', requests);
  const { unmount } = render(<MemoryRouter initialEntries={['/?run=41&finding=changed']}><Investigation projectId="p" /></MemoryRouter>);
  try {
    await screen.findByText(event.observed);
    screen.getByText(/Show “Invalid ZIP code”/);
    screen.getByText('Pending diagnosis');
    screen.getByText('Scores unavailable');
    expect(screen.queryByText('Correct rejection')).toBeNull();
    const frame = screen.getByLabelText('Open original evidence');
    frame.focus();
    fireEvent.click(frame);
    expect(screen.queryByText('Report')).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.activeElement).toBe(frame);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('combobox', { name: 'Finding' }));
    fireEvent.click(screen.getByRole('option', { name: '2 · Hidden warning', hidden: true }));
    screen.getByText('Confirmed failure');
    screen.getByText('Warning hidden');
    const evidence = screen.getByRole('button', { name: 'Evidence' });
    evidence.focus();
    fireEvent.click(evidence);
    screen.getByText(/visibility.*99%/);
    fireEvent.click(screen.getByText('Report'));
    expect(await screen.findByText(/Report linked/)).toBe(document.activeElement);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(evidence));
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});

it.each([
  ['wrong-failure', 'Wrong failure', 'failed'],
  ['unexpected-pass', 'Unexpected pass', 'passed'],
  [undefined, 'No report filed', 'failed'],
])('shows the raw attempt without a finding (%s)', async (verdict, label, outcome) => {
  const event = {
    runId: '42', stepId: 'health', screenId: 'API', action: 'assert', intent: 'health',
    seq: 1, status: outcome, errors: [], outcome, verdict,
    comparison: outcome === 'failed' ? {
      errorCode: 'api-check', expected: '200', observed: '500', elapsedMs: 45, deadlineMs: 1000,
    } : undefined,
  };
  vi.stubGlobal('fetch', async (url: string) => Response.json(url.endsWith('/snapshot')
    ? { state: {}, events: [event] } : []));
  const { unmount } = render(<MemoryRouter initialEntries={['/?run=42']}><Investigation projectId="p" /></MemoryRouter>);
  try {
    await screen.findByText(label);
    if (outcome === 'failed') {
      screen.getByText('HTTP 200');
      screen.getByText('HTTP 500');
      screen.getByText(/45 ms/);
    } else screen.getByText('passed');
    expect(screen.queryByText('Report')).toBeNull();
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});

it('shows what was expected and observed for a failed run in the panel', async () => {
  const event = { runId: '43', stepId: 'zip', screenId: 'Delivery', action: 'fill', intent: 'Enter ZIP', seq: 1,
    status: 'failed', errors: [], outcome: 'failed', branchId: 'a', observed: 'Delivery showed a ZIP warning' };
  vi.stubGlobal('fetch', async (url: string) => Response.json(url.endsWith('/snapshot')
    ? { state: { workflowId: 'w', revision: 3, revisionId: 'r', branches: [{ id: 'a', status: 'failed' }] }, events: [event] }
    : url.endsWith('/findings') ? []
    : { id: 'r', draft: { steps: [{ id: 'zip', target: 'Enter ZIP code', outcome: { expected: ['Payment opens'] } }] } }));
  const onProgress = vi.fn();
  const { unmount } = render(<MemoryRouter initialEntries={['/?view=findings&run=43']}>
    <Investigation projectId="p" workflowTitle="Guest checkout" onProgress={onProgress} />
  </MemoryRouter>);
  try {
    await screen.findByText('Delivery showed a ZIP warning');
    expect(screen.getByText('Expected').nextElementSibling?.textContent).toBe('Payment opens');
    expect(screen.getByText('Observed').nextElementSibling?.textContent).toBe('Delivery showed a ZIP warning');
    screen.getByRole('button', { name: 'Edit step' });
    screen.getByRole('button', { name: 'Run again' });
    expect(onProgress).toHaveBeenLastCalledWith({ passedStepIds: [], failedStepId: 'zip' });
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});
