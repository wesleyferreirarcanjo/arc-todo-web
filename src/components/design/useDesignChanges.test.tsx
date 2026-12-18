import { StrictMode, type ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { DesignDoc, DesignPageSummary } from '../../types/design';

const api = vi.hoisted(() => ({
  markDesignPageSeen: vi.fn(async (_o: string, _p: string, _id: string, v: number) => ({ seen_version: v })),
  fetchDesignVersions: vi.fn(async () => [{ id: 'old', page_version: 3 }]),
  fetchDesignVersion: vi.fn(async () => ({ doc: { schema: 1, nodes: [] } })),
}));
vi.mock('../../lib/api/design', () => api);
const { useDesignChanges } = await import('./useDesignChanges');

const page = { id: 'p1', version: 5, seen_version: 3, updated_by_agent: 'Claude Code', updated_task_ref: '#arc-1', updated_at: '2026-01-01T00:00:00Z' } as DesignPageSummary;
const doc = { schema: 1, nodes: [] } as unknown as DesignDoc;
const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;

it('keeps the change for the whole visit and marks the page seen only on leave', async () => {
  const onSeen = vi.fn();
  const { result, rerender } = renderHook(
    ({ mode }: { mode: 'view' | 'edit' }) => useDesignChanges({ orgId: 'o', projectId: 'p', page, version: 5, doc, mode, onSeen }),
    { wrapper, initialProps: { mode: 'view' } },
  );
  await waitFor(() => expect(result.current.before).not.toBeNull());
  expect(result.current.changed).toBe(true);
  expect(result.current.by).toMatchObject({ name: 'Claude Code', task: '#arc-1' });
  await new Promise((r) => setTimeout(r, 10));
  expect(api.markDesignPageSeen).not.toHaveBeenCalled();

  rerender({ mode: 'edit' });
  await waitFor(() => expect(api.markDesignPageSeen).toHaveBeenCalledWith('o', 'p', 'p1', 5));
  await waitFor(() => expect(onSeen).toHaveBeenCalledWith('p1', 5));
  expect(result.current.changed).toBe(false);
});
