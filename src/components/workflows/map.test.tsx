import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { layoutMap, mobileFork, SystemMap } from './SystemMap';
import { phase } from './Branch';

it('keeps one entry and seven forks when a recorded visit loops back', () => {
  const edges = [[0,1],[0,2],[1,3],[1,4],[3,5],[3,6],[2,7],[7,0]].map(([a,b]) =>
    ({from:String(a),to:String(b),label:'',count:1,authored:true}));
  const layout = layoutMap(['0'], edges, false, false);
  expect([...layout.values()].map(p => [p.x,p.y])).toEqual([
    [14,552],[218,452],[218,652],[422,352],[422,552],[422,752],[626,252],[626,452],
  ]);
  expect(layoutMap(['0'],edges,true,false).get('7')).toMatchObject({x:645,y:774});
  expect(layoutMap(['0'],edges,true,false).get('5')).toMatchObject({x:949,y:234});
  expect(layoutMap(['0'],edges,true,false).get('6')).toMatchObject({x:949,y:474});
  const mobile = layoutMap(['0'],edges,false,true);
  for (const [parent, top, bottom] of [['0','1','2'],['1','3','4'],['3','5','6']]) {
    const fork = mobileFork(parent, mobile.get(parent)!);
    expect(fork.get(top)).toMatchObject({x:220,y:425});
    expect(fork.get(bottom)).toMatchObject({x:220,y:625});
  }
});

it('cycles three times and rests under reduced motion', () => {
  expect([0,750,1500,4500,5000].map(t=>phase(t,false))).toEqual([0,.5,0,0,0]);
  expect(phase(750,true)).toBe(0);
});

it('outlines the screen a run is on and mutes screens it did not reach', () => {
  const map = {
    groups: [{ workflowId: 'w', revision: 1, title: 'Checkout', module: 'Shop', entryId: 's1' }],
    states: ['s1', 's2', 's3'].map(id => ({ id, screenId: id, title: id, coverage: 'untested' as const })),
    edges: [{ from: 's1', to: 's2', label: 'Next', count: 1, authored: true }, { from: 's2', to: 's3', label: 'Pay', count: 0, authored: true }],
  };
  render(<SystemMap projectId="p" impact={{ report: undefined, status: null, revision: undefined }} map={map} group={map.groups[0]}
    mobile={false} inspect={() => {}} activeState="s2" reached={new Set(['s1', 's2'])} />);
  const node = (title: string) => screen.getByText(title, { selector: 'strong' }).closest('.wf-node')!;
  expect(node('s2').getAttribute('data-active')).toBe('true');
  expect(node('s3').getAttribute('data-muted')).toBe('true');
  expect(node('s1').getAttribute('data-muted')).toBe('false');
});

it('keeps independent entries and their children apart', () => {
  const edges = [['a','b'],['x','y']].map(([from,to]) => ({ from, to, label: '', count: 0, authored: true }));
  const points = layoutMap(['a','x'], edges, false, false);
  expect([...points.keys()].sort()).toEqual(['a','b','x','y']);
  for (const a of points.values()) for (const b of points.values()) {
    if (a !== b && a.x === b.x) expect(Math.abs(a.y-b.y)).toBeGreaterThanOrEqual(195);
  }
});

it('highlights shared screens with only the selected steps', () => {
  const groups = ['a','b'].map(workflowId => ({ workflowId, title: workflowId, module: '', revision: 1, entryId: 'shared' }));
  const states = ['shared','other','isolated'].map(id => ({
    id, title: id, screenId: id, coverage: 'fresh' as const,
    members: groups.slice(id === 'shared' ? 0 : 1).map(({ workflowId }) => ({ workflowId, screenId: id, stepIds: ['one'] })),
  }));
  const props = { map: { groups, states, edges: [{ from: 'shared', to: 'other', workflowIds: ['b'], count: 1, label: '', authored: true }] },
    group: groups[0], mobile: false, projectId: 'p', inspect: () => {}, impact: { report: undefined, status: null, revision: undefined } };
  const { container, rerender } = render(<SystemMap {...props} selected="a" />);
  expect(container.querySelectorAll('[data-muted=true]')).toHaveLength(2);
  expect(container.querySelector('[data-muted=true]')).toHaveTextContent('other');
  expect(container.querySelector('[data-muted=false]')).toHaveTextContent('Passed · 1 step');
  rerender(<SystemMap {...props} />);
  expect(container.querySelector('[data-muted=true]')).toBeNull();
});
