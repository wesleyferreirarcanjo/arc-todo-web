/** Whether an agent is working, in one place for every goal view (#arc-1418). */
import type { AgentRun } from '../api/agentRuns';

export type RunState = 'working' | 'stopping' | 'quiet' | 'lost' | 'stopped';

/** Silence after which an agent that sends signs of life is gone. */
const LOST_MS = 3 * 60_000;
/** Silence after which an agent without signs of life is no longer said to work. */
const QUIET_MS = 2 * 60_000;

const NAMES: [RegExp, string][] = [[/^claude[- ]code\b/i, 'Claude'], [/^codex\b/i, 'Codex']];

/** `seenAt` is when the agent was last heard, by this browser's clock. */
export function runState(run: AgentRun, seenAt: number, now: number, stopping = !!run.stopping): RunState {
  const silent = now - seenAt;
  if (run.stopped || run.end_kind === 'ended') return 'stopped';
  if (run.end_kind === 'lost' || (run.signal && silent >= LOST_MS)) return 'lost';
  if (stopping) return 'stopping';
  return !run.signal && silent >= QUIET_MS ? 'quiet' : 'working';
}

/** Gone: it is not heard from again unless it comes back. */
export const isOver = (state: RunState) => state === 'stopped' || state === 'lost';

export function agentName(run: AgentRun): string {
  return run.job_title || run.label || NAMES.reduce((name, [from, to]) => name.replace(from, to), run.agent_name);
}

/** The words that stand beside the shape of a state. */
export function stateWords(state: RunState, run: AgentRun, seenAt: number, now: number): string {
  if (state === 'working' || state === 'stopping') return state;
  if (state === 'quiet') return `no news for ${Math.floor((now - seenAt) / 60_000)} min`;
  const at = new Date((state === 'stopped' && ((run.stopped && run.last_delivered_at) || run.ended_at)) || seenAt);
  // The line never breaks before AM or PM.
  const time = at.toLocaleTimeString(undefined, { timeStyle: 'short' }).replace(/\s/g, '\u00a0');
  return `${state === 'stopped' ? 'stopped' : 'lost contact'} ${time}`;
}
