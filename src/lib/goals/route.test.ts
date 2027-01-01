import { describe, expect, it } from 'vitest';
import { readRoute, writeRoute, type GoalsRoute } from './route';

const wall: GoalsRoute = { project: null, system: null, view: 'projects', goal: null };

describe('goals address', () => {
  it.each<[string, GoalsRoute]>([
    ['', wall],
    ['?view=board', { ...wall, view: 'board' }],
    ['?view=backlog', { ...wall, view: 'backlog' }],
    ['?project=pos', { ...wall, project: 'pos', view: 'board' }],
    ['?project=pos&view=map', { ...wall, project: 'pos', view: 'map' }],
    ['?project=pos&view=backlog', { ...wall, project: 'pos', view: 'backlog' }],
    ['?project=pos&system=s1&goal=12', { project: 'pos', system: 's1', view: 'board', goal: '12' }],
    ['?project=pos&system=s1&view=plan', { project: 'pos', system: 's1', view: 'plan', goal: null }],
    ['?goal=arc-1317', { ...wall, goal: 'arc-1317' }],
  ])('round trips %j', (search, route) => {
    expect(readRoute(search)).toEqual(route);
    expect(writeRoute(route)).toBe(search);
  });

  it('falls back to the wall on unknown values', () => {
    expect(readRoute('?view=list&goal=abc&project=a%2Fb&system=s1')).toEqual(wall);
  });

  it('has no map outside a project', () => {
    expect(readRoute('?view=map')).toEqual(wall);
  });

  it('has no plan without a system', () => {
    expect(readRoute('?project=pos&view=plan').view).toBe('board');
  });

  it('has no wall inside a project and no system outside one', () => {
    expect(readRoute('?project=pos&view=projects').view).toBe('board');
    expect(writeRoute({ ...wall, project: 'pos', system: null })).toBe('?project=pos');
    expect(writeRoute({ ...wall, system: 's1' })).toBe('');
  });
});
