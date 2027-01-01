import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fetchNewsCount } from '../lib/api/news';
import { setNewsCount, useNewsCount } from './useNewsCount';

vi.mock('../lib/api/news', () => ({ fetchNewsCount: vi.fn() }));
vi.mock('../lib/auth/tokenStorage', () => ({ getToken: () => 'token' }));

const ask = vi.mocked(fetchNewsCount);
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
function show(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  ask.mockReset().mockResolvedValue({ count: 3 });
  setNewsCount(0);
});
afterEach(() => {
  cleanup();
  show(false);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('reads once for two listeners, then every minute, and stops with the last one', async () => {
  const one = renderHook(useNewsCount);
  const two = renderHook(useNewsCount);
  await pass(0);
  expect([one.result.current, two.result.current]).toEqual([3, 3]);
  expect(ask).toHaveBeenCalledTimes(1);
  await pass(60_000);
  expect(ask).toHaveBeenCalledTimes(2);
  one.unmount();
  two.unmount();
  await pass(180_000);
  expect(ask).toHaveBeenCalledTimes(2);
});

it('does not read while the tab is hidden, and reads when it shows again', async () => {
  renderHook(useNewsCount);
  await pass(0);
  show(true);
  await pass(180_000);
  expect(ask).toHaveBeenCalledTimes(1);
  show(false);
  expect(ask).toHaveBeenCalledTimes(2);
});

it('keeps the number when a read fails', async () => {
  const { result } = renderHook(useNewsCount);
  await pass(0);
  ask.mockRejectedValueOnce(new Error('offline'));
  await pass(60_000);
  expect(result.current).toBe(3);
});

it('ignores a read that began before the person opened News', async () => {
  let answer = (_: { count: number }) => {};
  ask.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
  const { result } = renderHook(useNewsCount);
  act(() => setNewsCount(0));
  answer({ count: 3 });
  await pass(0);
  expect(result.current).toBe(0);
});
