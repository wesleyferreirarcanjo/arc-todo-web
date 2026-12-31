import { useId } from 'react';
import type { FlowEdge, FlowNode } from '../../../lib/api/discussions';
import { shows, type BlockOf, type Follow } from './types';

const W = 168;
const H = 64;
const GAP_X = 56;
const GAP_Y = 16;

/** Longest path from a start. Bounded by the node count, so a cycle ends. */
function depths(nodes: FlowNode[], edges: FlowEdge[]) {
  const depth = new Map(nodes.map((n) => [n.id, 0]));
  for (let pass = 1; pass < nodes.length; pass += 1) {
    for (const e of edges) {
      depth.set(e.to, Math.min(Math.max(depth.get(e.to)!, depth.get(e.from)! + 1), nodes.length - 1));
    }
  }
  return depth;
}

export function Flow({ block, follow }: { block: BlockOf<'flow'>; follow: Follow }) {
  const marker = useId();
  const nodes = block.nodes.filter((n) => shows(n, follow));
  const ids = new Set(nodes.map((n) => n.id));
  const edges = block.edges.filter((e) => shows(e, follow) && ids.has(e.from) && ids.has(e.to));
  const depth = depths(nodes, edges);
  const rows: number[] = [];
  const at = new Map(nodes.map((n) => {
    const col = depth.get(n.id)!;
    const row = rows[col] ?? 0;
    rows[col] = row + 1;
    return [n.id, { x: col * (W + GAP_X), y: row * (H + GAP_Y) }];
  }));
  const width = Math.max(1, rows.length) * (W + GAP_X) - GAP_X;
  const height = Math.max(1, ...rows.filter(Boolean)) * (H + GAP_Y) - GAP_Y;
  const label = (id: string) => nodes.find((n) => n.id === id)!.label;
  const summary = [
    nodes.map((n) => n.label).join(', '),
    ...edges.map((e) => `${label(e.from)} to ${label(e.to)}${e.label ? ` (${e.label})` : ''}`),
  ].join('. ');

  return (
    <div className="discussion-scroll" tabIndex={0} role="group" aria-label={block.title ?? 'Flow'}>
      <svg className="flow" role="img" aria-label={summary} width={width + 4} height={height + 4}
        viewBox={`-2 -2 ${width + 4} ${height + 4}`}>
        <defs>
          <marker id={marker} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
            <path d="M0 0 10 5 0 10z" />
          </marker>
        </defs>
        {edges.map((e) => {
          const from = at.get(e.from)!;
          const to = at.get(e.to)!;
          const x1 = from.x + W;
          const y1 = from.y + H / 2;
          const x2 = to.x;
          const y2 = to.y + H / 2;
          const mid = (x1 + x2) / 2;
          return (
            <g key={`${e.from}>${e.to}`} className="discussion-in">
              <path className="flow-edge" markerEnd={`url(#${marker})`} d={`M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`} />
              {e.label && <text x={mid} y={(y1 + y2) / 2 - 6} textAnchor="middle">{e.label}</text>}
            </g>
          );
        })}
        {nodes.map((n) => (
          <foreignObject key={n.id} className="discussion-in" {...at.get(n.id)!} width={W} height={H}>
            <div className="flow-node">{n.label}</div>
          </foreignObject>
        ))}
      </svg>
    </div>
  );
}
