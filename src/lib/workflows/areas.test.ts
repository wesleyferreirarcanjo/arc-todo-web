import { expect, it } from 'vitest';
import { actionLabel, areaStatus, buildAreas, layoutArea, runMarks } from './areas';
import type { WorkflowSummary } from './library';
import type { WorkflowMap } from './map';

const group = (workflowId: string, module: string, entryId = '') => ({ workflowId, module, entryId, revision: 1, title: workflowId });
const state = (title: string, members: Record<string, string[]>, actions: string[] = []) => ({
  id: title, screenId: title, title, coverage: 'untested' as const, actions,
  members: Object.entries(members).map(([workflowId, stepIds]) => ({ workflowId, screenId: title, stepIds })),
});
const edge = (from: string, to: string, ...workflowIds: string[]) => ({ from, to, label: 'success', count: 0, authored: true, workflowIds });

const map: WorkflowMap = {
  groups: [group('nav', 'Navigation'), group('forms', 'Forms'), group('docs', 'Diagrams and wireframes', 'Diagrams hub')],
  states: [
    state('Diagrams hub', { nav: ['1'], forms: ['1', '2'], docs: ['1', '3'] }, ['click Diagrams', 'navigate https://site.test/diagrams']),
    state('New diagram form', { forms: ['a', 'b'], docs: ['2'] }, ['click New diagram']),
    state('Diagrams in one project', { docs: ['4'] }),
    state('Wireframes hub', { nav: ['2'], docs: ['5'] }),
  ],
  edges: [
    edge('Diagrams hub', 'New diagram form', 'docs', 'forms'), edge('New diagram form', 'Diagrams hub', 'docs'),
    edge('Diagrams hub', 'Diagrams in one project', 'docs'), edge('Diagrams in one project', 'Wireframes hub', 'docs'),
  ],
};

it('puts shared screens in the area their title names and keeps every workflow reachable', () => {
  const { areas } = buildAreas(map);
  expect(Object.fromEntries(areas.map(a => [a.name, a.cards.map(c => c.title)]))).toEqual({
    Diagrams: ['Diagrams hub', 'New diagram form', 'Diagrams in one project'],
    Wireframes: ['Wireframes hub'],
    Navigation: ['nav'],
    Forms: ['forms'],
  });
  expect(areas[0].cards[0].action).toBe('Open /diagrams');
});

it('joins recorded copies of one screen into one card', () => {
  const copy = { ...map.states[0], id: 'recorded' };
  const { areas, cardOf } = buildAreas({ ...map, states: [...map.states, copy] });
  expect(areas[0].cards).toHaveLength(3);
  expect(cardOf.get('recorded')).toBe('Diagrams hub');
});

it('keeps the path on one row, drops the cancelled form below and never overlaps', () => {
  const { areas, links } = buildAreas(map);
  const { placed } = layoutArea(areas[0].cards, links, 5);
  expect(placed.map(p => [p.card.title, p.col, p.row])).toEqual([
    ['Diagrams hub', 0, 0], ['Diagrams in one project', 1, 0], ['New diagram form', 1, 1],
  ]);
});

it('wraps a long path and terminates on a loop', () => {
  const cards = 'abcdefg'.split('').map(id => ({ id, title: id, action: '', states: [], members: [] }));
  const links = cards.map((c, i) => ({ from: c.id, to: cards[(i + 1) % 7].id }));
  const { placed, columns, rows } = layoutArea(cards, links, 3);
  expect([placed.length, columns, rows]).toEqual([7, 3, 3]);
  expect(new Set(placed.map(p => p.col + '/' + p.row)).size).toBe(7);
});

it('names steps by what a person does', () => {
  const id = '57df4a79-d87d-40e1-9fb0-2da29d8ebecf';
  expect(actionLabel('click', 'New diagram')).toBe('Click New diagram');
  expect(actionLabel('navigate', 'https://site.test/board')).toBe('Open /board');
  expect(actionLabel('navigate', `https://site.test/organizations/${id}/projects/${id}/diagrams`)).toBe('Open the project');
  expect(actionLabel('navigate', `https://site.test/organizations/${id}/projects/${id}/wireframes/${id}`)).toBe('Open a wireframe');
  expect(actionLabel('navigate', `https://site.test/names/${id}?mode=shortlist`)).toBe('Open Shortlist');
  expect(actionLabel('navigate', 'https://site.test/board?task=arc-1')).toBe('Open a task');
});

it('reports trouble before progress and marks where the latest run ended', () => {
  const rows = (results: Record<string, string>) => new Map(Object.entries(results).map(([id, lastResult]) =>
    [id, { workflowId: id, lastResult, lastRunId: 'run' } as WorkflowSummary]));
  expect(areaStatus(['a', 'b'], rows({ a: 'passed', b: 'blocked' }))).toEqual(['1 stopped', 'warning']);
  expect(areaStatus(['a', 'b'], rows({ a: 'passed' }))).toEqual(['1 of 2 passed', 'neutral']);
  expect(areaStatus(['a'], rows({}))).toEqual(['Not run', 'neutral']);
  const visited = { ...map, states: map.states.map((s, i) => i === 1 ? { ...s, visits: [{ runId: 'run', order: 2, outcome: '' }] } : s) };
  const { cardOf } = buildAreas(visited);
  expect([...runMarks(visited, cardOf, rows({ docs: 'failed' }))]).toEqual([['New diagram form', ['Failed here', 'danger']]]);
  expect([...runMarks(map, cardOf, rows({ docs: 'running' }))]).toEqual([['Diagrams hub', ['Running', 'info']]]);
});
