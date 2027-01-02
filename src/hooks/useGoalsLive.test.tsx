import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GoalCard } from '../lib/api/goals';

const fake = vi.hoisted(() => ({
  send: (_event: string, _data: unknown) => undefined as void,
  end: () => undefined as void,
  streams: 0,
  lists: 0,
  runs: [] as unknown[],
  running: ['a', 'b'],
}));

const card = (id: string, extra: Partial<GoalCard> = {}) =>
  ({ id, projectId: 'p1', title: id, stage: 'running', need: null, ...extra }) as GoalCard;

vi.mock('../lib/api/goals', () => ({
  fetchGoalsSummary: async () => [{ projectId: 'p1', organizationId: 'o1', name: 'One', needs: [] }],
  fetchGoals: async () => {
    fake.lists += 1;
    return { items: fake.running.map((id) => card(id)), next: null };
  },
  streamGoals: (onEvent: typeof fake.send, onEnd: typeof fake.end) => {
    fake.streams += 1;
    fake.send = onEvent;
    fake.end = onEnd;
    return () => undefined;
  },
}));
vi.mock('../lib/api/agentRuns', () => ({ fetchRecentRuns: async () => ({ runs: fake.runs }) }));

const { useGoalsLive } = await import('./useGoalsLive');

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const flush = () => act(() => vi.advanceTimersByTimeAsync(0));

it('replaces one goal, and connects again after 5 s reading the list once', async () => {
  const unreachable = vi.fn();
  window.addEventListener('arc-todo:api-unreachable', unreachable);
  const { result } = renderHook(() => useGoalsLive());
  expect(result.current.connected).toBe(false);
  act(() => fake.send('heartbeat', null));
  await flush();
  expect(result.current.connected).toBe(true);

  const b = result.current.goals.get('b');
  act(() => fake.send('goal', card('a', { title: 'new', need: { id: 'n', kind: 'decide', question: '?' } })));
  expect(result.current.goals.get('a')?.title).toBe('new');
  expect(result.current.goals.get('b')).toBe(b);
  expect(result.current.needs).toBe(1);

  act(() => fake.end());
  expect(result.current.connected).toBe(false);
  expect(unreachable).toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(4_999));
  expect([fake.streams, fake.lists]).toEqual([1, 1]);
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect([fake.streams, fake.lists]).toEqual([2, 2]);
  act(() => fake.send('heartbeat', null));
  expect(result.current.connected).toBe(true);
  window.removeEventListener('arc-todo:api-unreachable', unreachable);
});

it('drops a card that became a step, and takes it back after Undo', async () => {
  const { result } = renderHook(() => useGoalsLive());
  act(() => fake.send('heartbeat', null));
  await flush();
  act(() => fake.send('gone', { id: 'a' }));
  expect([result.current.goals.has('a'), result.current.gone?.has('a')]).toEqual([false, true]);
  act(() => fake.send('goal', card('a')));
  expect([result.current.goals.has('a'), result.current.gone?.has('a')]).toEqual([true, false]);
});

it('keeps an approved goal as done when the answer makes it read the lists again', async () => {
  const { result } = renderHook(() => useGoalsLive());
  act(() => fake.send('heartbeat', null));
  await flush();
  fake.running = ['b'];
  act(() => fake.send('goal', card('a', { stage: 'done' })));
  act(() => fake.send('need', { goalId: 'a', needId: 'n', state: 'answered' }));
  await flush();
  expect(result.current.goals.get('a')?.stage).toBe('done');

  // What happened while the connection was lost is not known, so nothing old is kept.
  act(() => fake.end());
  await act(() => vi.advanceTimersByTimeAsync(5_000));
  expect(result.current.goals.has('a')).toBe(false);
  fake.running = ['a', 'b'];
});

it('is not live after a long silence', async () => {
  const { result } = renderHook(() => useGoalsLive());
  act(() => fake.send('heartbeat', null));
  await flush();
  await act(() => vi.advanceTimersByTimeAsync(46_000));
  expect(result.current.connected).toBe(false);
});

it('lists an agent without a goal, then as quiet, then no more', async () => {
  const run = (id: string, over = {}) => ({ id, project_id: 'p1', agent_name: id, task_id: null, last_seen_at: new Date().toISOString(), ...over });
  fake.runs = [run('loose')];
  const { result } = renderHook(() => useGoalsLive());
  act(() => fake.send('heartbeat', null));
  await flush();
  act(() => fake.send('run', run('free', { task_id: 'a', state: 'done' })));
  // An agent that finished its job is still there, on no goal.
  expect(result.current.runs.map((r) => [r.id, r.task_id])).toEqual([['loose', null], ['free', null]]);
  const beat = async (seconds: number) => {
    for (let at = 0; at < seconds; at += 30) {
      await act(() => vi.advanceTimersByTimeAsync(30_000));
      act(() => fake.send('heartbeat', null));
    }
  };
  await beat(120);
  expect([result.current.runs.length, result.current.quiet?.length]).toEqual([0, 2]);
  await beat(540);
  expect(result.current.quiet).toEqual([]);
  fake.runs = [];
});

it('keeps a lost or stopped agent while the API lists it, until another holds its job', async () => {
  const old = new Date(Date.now() - 20 * 60_000).toISOString();
  const run = (id: string, over = {}) =>
    ({ id, project_id: 'p1', task_id: 'a', job_id: `job-${id}`, agent_name: id, last_seen_at: old, ...over });
  fake.runs = [run('ended', { end_kind: 'ended' }), run('silent', { signal: true }), run('forgotten')];
  const { result } = renderHook(() => useGoalsLive());
  act(() => fake.send('heartbeat', null));
  await flush();
  const ids = () => [...result.current.runs, ...(result.current.quiet ?? []).map((seen) => seen.run)].map((r) => r.id).sort();
  expect(ids()).toEqual(['ended', 'silent']);

  // A heartbeat after "stopped" brings it back; a frame without news does not.
  act(() => fake.send('run', run('ended', { end_kind: null, last_seen_at: new Date().toISOString() })));
  act(() => fake.send('run', run('silent', { signal: true, pending: 1 })));
  expect(result.current.runs.map((r) => r.id)).toEqual(['ended']);

  act(() => fake.send('run', run('new', { job_id: 'job-silent', signal: true, last_seen_at: new Date().toISOString() })));
  expect(ids()).toEqual(['ended', 'new']);
  // Silence alone moves an agent out of the working ones, without any event.
  for (let at = 0; at < 6; at += 1) {
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    act(() => fake.send('heartbeat', null));
  }
  expect(result.current.runs.map((r) => r.id)).toEqual([]);
  fake.runs = [];
});

it('forgets an agent that ends after it finished its job', async () => {
  const run = (over = {}) =>
    ({ id: 'helper', project_id: 'p1', task_id: 'a', job_id: null, state: 'done', agent_name: 'h', last_seen_at: new Date().toISOString(), ...over });
  const { result } = renderHook(() => useGoalsLive());
  act(() => fake.send('heartbeat', null));
  await flush();
  act(() => fake.send('run', run()));
  expect(result.current.runs).toHaveLength(1);
  act(() => fake.send('run', run({ end_kind: 'ended' })));
  expect([result.current.runs, result.current.quiet]).toEqual([[], []]);
});
