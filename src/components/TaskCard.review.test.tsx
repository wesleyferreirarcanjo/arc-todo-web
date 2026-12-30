import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ReviewActions, ReviewBoard } from './ReviewActions';
import type { Task } from '../types/todo';

const item = { taskId: 'inbox', projectId: 'lab', revision: 'rev', displayId: '#LAB-8',
  readiness: 'ready', pinned: false, decisions: [{ decisionId: 'one' }, { decisionId: 'two' }] };
const task = { id: item.taskId, projectId: item.projectId, status: 'qa_test' } as Task;
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each([320, 1280])('keeps launch and personal priority independent at %i px', async width => {
  vi.stubEnv('VITE_VERIFICATION_REHEARSAL', '1');
  vi.stubGlobal('location', new URL('http://localhost:5173'));
  localStorage.setItem('arc_todo_token', 'demo');
  const writes: unknown[] = [];
  let pinned = false;
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toMatch(/^http:\/\/localhost:3000\/qa-runs\/review-inbox/);
    if (init.method === 'PUT') {
      const input = JSON.parse(String(init.body));
      writes.push(input);
      pinned = input.action === 'pin';
    }
    return Response.json({ version: pinned ? 'v2' : 'v1', nextOffset: null,
      items: [{ ...item, taskId: 'other' }, { ...item, pinned }] });
  });
  vi.stubGlobal('fetch', fetch);
  const details = vi.fn();
  render(<div style={{ width }} onPointerDown={details} onDoubleClick={details} onClick={details}>
    <ReviewBoard userId="demo"><ReviewActions task={task} revision="rev" /></ReviewBoard>
  </div>);
  const start = await screen.findByRole('button', { name: /Review now/ });
  expect(start.dataset.arcReview).toBe('1');
  expect(start.dataset.taskId).toBe('inbox');
  expect(start.dataset.projectId).toBe('lab');
  expect(start.dataset.reviewUser).toBe('demo');
  expect(start.dataset.revision).toBe('rev');
  expect(start.dataset.version).toBe('v1');
  expect(start.dataset.decisionId).toBe('one');
  fireEvent.pointerDown(start);
  fireEvent.doubleClick(start);
  fireEvent.click(start);
  expect(screen.getByRole('link', { name: /extension/i })).toHaveAttribute('target', '_blank');
  expect(fetch).toHaveBeenCalledTimes(1);
  const pin = screen.getByRole('button', { name: /Queue/ });
  fireEvent.click(pin);
  fireEvent.click(pin);
  expect(await screen.findByText('Queued')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Review now/ }).dataset.version).toBe('v2');
  expect(writes).toEqual([{ taskId: 'inbox', projectId: 'lab', revision: 'rev', expectedVersion: 'v1', action: 'pin' }]);
  fireEvent.click(screen.getByText('Queued'));
  await waitFor(() => expect(writes[1]).toMatchObject({ action: 'unpin', expectedVersion: 'v2' }));
  expect(details).not.toHaveBeenCalled();
});
