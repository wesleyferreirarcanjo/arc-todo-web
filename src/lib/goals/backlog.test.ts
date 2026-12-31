import { describe, expect, it } from 'vitest';
import type { GoalCard } from '../api/goals';
import { changesOf, groupsOf, merge, putBack, rangeOf, titlesOf, type Names } from './backlog';

const goal = (id: string, over: Partial<GoalCard> = {}) =>
  ({
    id,
    projectId: 'p1',
    systemId: null,
    featureId: null,
    stage: 'backlog',
    place: 'next',
    size: 'small',
    position: null,
    suggestion: null,
    lines: { done: 0, total: 1 },
    ...over,
  }) as GoalCard;

const names: Names = {
  projects: [
    { projectId: 'p1', name: 'One' },
    { projectId: 'p2', name: 'Two' },
  ],
  systems: [{ id: 's1', name: 'Calendar' }],
};

describe('groupsOf', () => {
  const items = [
    goal('a', { position: 2 }),
    goal('b', { projectId: 'p2', place: 'new' }),
    goal('c', { position: 1 }),
    goal('d', { place: 'later', systemId: 's1' }),
    goal('e', { place: 'later' }),
    goal('f', { place: 'dropped' }),
    goal('g', { place: null }),
  ];
  const ids = (groups: { name?: string; items: GoalCard[] }[]) =>
    groups.map((group) => [group.name, group.items.map((item) => item.id).join()]);

  it('groups New and Next by project at all projects, Next in order', () => {
    const groups = groupsOf(items, 'all', names);
    expect(ids(groups.new)).toEqual([['One', 'g'], ['Two', 'b']]);
    expect(ids(groups.next)).toEqual([['One', 'c,a']]);
    expect(groups.dropped.map((item) => item.id)).toEqual(['f']);
  });

  it('groups Later by system inside a project', () => {
    expect(ids(groupsOf(items, 'project', names).later)).toEqual([['Calendar', 'd'], ['Not placed yet', 'e']]);
  });
});

describe('backlog changes', () => {
  it('makes one title for each pasted line', () => {
    expect(titlesOf('- one\r\n\n2. two\nthree ')).toEqual(['one', 'two', 'three']);
  });

  it('picks a range in either direction', () => {
    expect(rangeOf(['a', 'b', 'c', 'd'], 'c', 'a')).toEqual(['a', 'b', 'c']);
    expect(rangeOf(['a', 'b'], null, 'b')).toEqual(['b']);
  });

  it('renumbers the project when one moves', () => {
    const items = [goal('a', { position: 1 }), goal('b', { position: 2 }), goal('c', { position: 3 })];
    const moved = changesOf(items, ['c'], { before: 'a' });
    expect(moved.map((item) => [item.id, item.position])).toEqual([['c', 0], ['a', 1], ['b', 2]]);
  });

  it('plans small with a finish line to Ready, the rest to Discuss, and they leave', () => {
    const items = [goal('a'), goal('b', { lines: { done: 0, total: 0 } }), goal('c', { size: 'large' })];
    const planned = changesOf(items, ['a', 'b', 'c'], 'plan');
    expect(planned.map((item) => item.stage)).toEqual(['ready', 'discuss', 'discuss']);
    expect(merge(items, planned)).toEqual([]);
  });

  it('puts an undone item back where it was', () => {
    const items = [goal('a'), goal('b'), goal('c')];
    expect(putBack([items[0], items[2]], [items[1]], ['a', 'b', 'c']).map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });

  it('applies the suggestion on accept', () => {
    const item = goal('a', { place: 'new', suggestion: { place: 'later', size: 'medium', why: '' } });
    expect(changesOf([item], ['a'], 'accept')[0]).toMatchObject({ place: 'later', size: 'medium', suggestion: null });
  });
});
