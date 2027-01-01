import { describe, expect, it } from 'vitest';
import { layoutFlow } from './flowLayout';

const nodes = ['ask', 'ready', 'start', 'done'].map((id) => ({ id, label: id }));
const line = [{ from: 'ask', to: 'ready' }, { from: 'ready', to: 'start' }, { from: 'start', to: 'done' }];

describe('layoutFlow', () => {
  it('keeps one box for each row when an arrow closes a loop, and sends that arrow round the side', () => {
    const flow = layoutFlow(nodes, [...line, { from: 'start', to: 'ask', label: 'again' }], 400);
    expect(new Set(flow.nodes.map((n) => n.y)).size).toBe(4);
    expect(new Set(flow.nodes.map((n) => n.x)).size).toBe(1);
    expect(flow.edges[3].x).toBeGreaterThan(flow.nodes[0].x + flow.box.w);
    expect(flow.width).toBeLessThanOrEqual(400);
  });

  it('reads across when there is room and down when there is not', () => {
    expect(new Set(layoutFlow(nodes, line, 800).nodes.map((n) => n.y)).size).toBe(1);
    expect(new Set(layoutFlow(nodes, line, 300).nodes.map((n) => n.x)).size).toBe(1);
  });

  it('draws nothing for an empty flow and survives an arrow to the same box', () => {
    expect(layoutFlow([], [], 300).nodes).toEqual([]);
    expect(layoutFlow(nodes.slice(0, 1), [{ from: 'ask', to: 'ask' }], 300).edges).toHaveLength(1);
  });
});
