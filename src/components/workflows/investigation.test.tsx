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
    fireEvent.change(screen.getByLabelText('Finding'), { target: { value: 'hidden' } });
    screen.getByText('Confirmed failure');
    screen.getByText('Warning hidden');
    const evidence = screen.getByText('Evidence');
    evidence.focus();
    fireEvent.click(evidence);
    screen.getByText(/visibility.*99%/);
    fireEvent.click(screen.getByText('Report'));
    expect(await screen.findByText(/Report linked/)).toBe(document.activeElement);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.activeElement).toBe(evidence);
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});
