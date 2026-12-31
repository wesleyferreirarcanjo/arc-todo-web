import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import type { CardAddress, ProjectState } from '../api/goalSwitch';
import { boardTarget, goalAddress } from './oldLinks';
import { readRoute, writeRoute } from './route';

const project = (projectId: string, acronym: string, goalsSince: string | null): ProjectState => ({
  projectId, organizationId: 'o', name: acronym, acronym, color: null, goalsSince, broughtOver: false,
});
const projects = [project('on', 'arc', '2026-12-31'), project('off', 'cms', null)];
const found = (over: Partial<CardAddress> = {}): CardAddress => ({
  taskId: 't', displayId: '#arc-12', organizationId: 'o', projectId: 'on',
  goalsSince: '2026-12-31', goalDisplayId: '#arc-12', jobId: null, ...over,
});
const to = (query: string, answer: CardAddress | Error = found(), states = projects) =>
  boardTarget(new URLSearchParams(query), async () => states, async () => {
    if (answer instanceof Error) throw answer;
    return answer;
  });

describe('old links', () => {
  it('writes one address for a goal', () => {
    expect(goalAddress('#Arc-12')).toBe('/goals?goal=arc-12');
  });

  it('opens a card by number or by id as its goal', async () => {
    expect(await to('task=arc-12')).toEqual({ kind: 'goals', to: '/goals?goal=arc-12' });
    expect(await to('task=2b0c5c1e-0000-4000-8000-000000000000&old=1')).toEqual({ kind: 'goals', to: '/goals?goal=arc-12' });
  });

  it('opens a subtask as its goal with the job marked', async () => {
    const target = await to('task=arc-13', found({ taskId: 'job-1', jobId: 'job-1' }));
    expect(target).toEqual({ kind: 'goals', to: '/goals?goal=arc-12&job=job-1' });
    const route = readRoute('goal=arc-12&job=job-1');
    expect(route.job).toBe('job-1');
    expect(writeRoute(route)).toBe('?goal=arc-12&job=job-1');
  });

  it('says so when the card was deleted or cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await to('task=arc-99', new ApiError('gone', 404))).toEqual({ kind: 'gone' });
    expect(await to('task=xyz-1', new ApiError('no access', 403))).toEqual({ kind: 'gone' });
    expect(await to('task=arc-1', new TypeError('offline'))).toEqual({ kind: 'board' });
    vi.restoreAllMocks();
  });

  it('leaves a card of a project on the old board there', async () => {
    expect(await to('task=cms-1', found({ goalsSince: null }))).toEqual({ kind: 'board' });
  });

  it('sends the board without a card to Goals once a project is on goals', async () => {
    expect(await to('')).toEqual({ kind: 'goals', to: '/goals' });
    expect(await to('old=1')).toEqual({ kind: 'board' });
    expect(await to('', found(), [projects[1]])).toEqual({ kind: 'board' });
    expect(await to('organizationId=o&projectId=off')).toEqual({ kind: 'board' });
    expect(await to('organizationId=o&projectId=on&old=1')).toEqual({ kind: 'goals', to: '/goals?project=arc' });
  });
});
