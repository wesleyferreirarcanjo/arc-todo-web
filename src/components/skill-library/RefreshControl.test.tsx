import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from '../../lib/api/client';
import { RefreshControl } from './RefreshControl';

vi.mock('../../lib/api/client', () => ({ apiRequest: vi.fn() }));
const api = vi.mocked(apiRequest);
afterEach(() => { cleanup(); api.mockReset(); });

it('keeps the inventory after failure and retries with a fresh key', async () => {
  const reload = vi.fn();
  api.mockResolvedValueOnce([{ id: 'pc', name: 'Desk' }])
    .mockResolvedValueOnce({ jobId: 'one', status: 'queued' })
    .mockResolvedValueOnce({ status: 'failed', errorCode: 'publisher' })
    .mockResolvedValueOnce({ status: 'partial', unavailableSources: ['Claude'] });
  render(<RefreshControl onRefresh={reload} />);
  const refresh = await screen.findByRole('button', { name: 'Refresh' });
  await waitFor(() => expect(refresh).toBeEnabled());
  fireEvent.click(refresh);
  fireEvent.click(refresh);
  const retry = await screen.findByRole('button', { name: 'Retry' }, { timeout: 3000 });
  expect(reload).not.toHaveBeenCalled();
  expect(api.mock.calls[2][0]).toBe('/skill-library/refresh/one');
  fireEvent.click(retry);
  expect(await screen.findByText(/Claude/)).toBeVisible();
  expect(reload).toHaveBeenCalledTimes(1);
  expect(api.mock.calls[3][1]?.body).toEqual({ deviceId: 'pc', requestId: expect.any(String) });
  expect(api.mock.calls[3][1]?.body).not.toEqual(api.mock.calls[1][1]?.body);
});

it('never guesses a computer when none is online', async () => {
  api.mockResolvedValue([]);
  render(<RefreshControl onRefresh={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Refresh' }));
  expect(await screen.findByText(/online/i)).toBeVisible();
  expect(api.mock.calls.map(([path]) => path)).toEqual(['/skill-library/refresh/devices', '/skill-library/refresh/devices']);
});

it('stops pending work when the catalog is left', async () => {
  const reload = vi.fn();
  api.mockResolvedValueOnce([{ id: 'pc', name: 'Desk' }]).mockResolvedValueOnce({ jobId: 'one', status: 'running' });
  const view = render(<RefreshControl onRefresh={reload} />);
  const refresh = await screen.findByRole('button', { name: 'Refresh' });
  await waitFor(() => expect(refresh).toBeEnabled());
  fireEvent.click(refresh);
  expect(await screen.findByText('Updating library…')).toBeVisible();
  view.unmount();
  expect(api.mock.calls[1][1]?.signal?.aborted).toBe(true);
  expect(reload).not.toHaveBeenCalled();
});
