import { describe, expect, it } from 'vitest';
import type { AgentRun } from '../api/agentRuns';
import { agentName, runState, stateWords } from './runState';

const run = (over: Partial<AgentRun> = {}) => ({ agent_name: 'claude-code', ...over }) as AgentRun;
const NOW = Date.parse('2027-01-01T22:35:00');
const ago = (seconds: number) => NOW - seconds * 1000;

describe('runState', () => {
  it.each<[string, Partial<AgentRun>, number, string]>([
    ['ended', { end_kind: 'ended', signal: true }, 0, 'stopped'],
    ['ended and silent', { end_kind: 'ended', signal: true }, 600, 'stopped'],
    ['heard the Stop and still sends signs', { stopped: true, signal: true }, 0, 'stopped'],
    ['lost by the API', { end_kind: 'lost' }, 0, 'lost'],
    ['a signal, silent for 3 minutes', { signal: true }, 180, 'lost'],
    ['a signal, silent for less', { signal: true }, 179, 'working'],
    ['no signal, silent for 2 minutes', {}, 120, 'quiet'],
    ['no signal, silent for a long time', {}, 900, 'quiet'],
    ['no signal, silent for less', {}, 119, 'working'],
    ['asked to stop', { signal: true, stopping: true }, 0, 'stopping'],
    ['asked to stop, then gone', { signal: true, stopping: true }, 180, 'lost'],
  ])('%s', (_name, over, seconds, state) => {
    expect(runState(run(over), ago(seconds), NOW)).toBe(state);
  });

  it('names the agent by its job, then its label, then the program', () => {
    expect(agentName(run({ job_title: 'API', label: 'h1' }))).toBe('API');
    expect(agentName(run({ job_title: null, label: 'h1' }))).toBe('h1');
    expect(agentName(run({ label: '' }))).toBe('Claude');
    expect(agentName(run({ agent_name: 'codex' }))).toBe('Codex');
  });

  it('says when it stopped or was last heard', () => {
    const time = (at: number) => new Date(at).toLocaleTimeString(undefined, { timeStyle: 'short' }).replace(/\s/g, '\u00a0');
    expect(stateWords('stopped', run({ ended_at: new Date(ago(240)).toISOString() }), ago(300), NOW)).toBe(`stopped ${time(ago(240))}`);
    expect(stateWords('lost', run(), ago(240), NOW)).toBe(`lost contact ${time(ago(240))}`);
    expect(stateWords('quiet', run(), ago(250), NOW)).toBe('no news for 4 min');
  });
});
