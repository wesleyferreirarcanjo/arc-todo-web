import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ManualReviewPage } from './ManualReviewPage';

afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });
it.each([320, 1280])('only requests the authorized review at %i px', async width => {
  const taskId = '11111111-1111-4111-8111-111111111111';
  localStorage.setItem('arc_todo_token', 'demo');
  const fetch = vi.fn(async () => Response.json({ ready: true, taskId, userId: 'user',
    projectId: 'project', revision: 'fictional-inbox-v1', origin: location.origin,
    version: 'version', displayId: '#LAB-1', title: 'Inbox' }));
  vi.stubGlobal('fetch', fetch);
  render(<div style={{ width }}><ManualReviewPage taskId={taskId} /></div>);
  const launch = await screen.findByRole('button', { name: 'Review now' });
  expect(launch.dataset.arcReview).toBe('manual');
  expect(launch.dataset.taskId).toBe(taskId);
  fireEvent.click(launch);
  expect(screen.getByText(/press Enter/)).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
  launch.dataset.reviewAccepted = '1';
  fireEvent.click(launch);
  expect(screen.getByText(/press Enter/)).toBeTruthy();
  expect(screen.queryByText(/browser toolbar/)).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/qa-runs/manual-review/' + taskId),
    expect.objectContaining({ headers: { Authorization: 'Bearer demo' } }));
});
