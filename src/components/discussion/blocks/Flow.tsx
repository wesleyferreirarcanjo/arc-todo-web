import { useId, useLayoutEffect, useRef, useState } from 'react';
import { layoutFlow } from './flowLayout';
import { shows, type BlockOf, type Active } from './types';

/** Room around the drawing for arrows that turn outside the boxes. */
const EDGE = 16;

export function Flow({ block, active }: { block: BlockOf<'flow'>; active: Active }) {
  const marker = useId();
  const frame = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(640);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return undefined;
    const measure = () => { if (element.clientWidth) setRoom(element.clientWidth - 2 * EDGE); };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);

  const nodes = block.nodes.filter((n) => shows(n, active));
  const ids = new Set(nodes.map((n) => n.id));
  const edges = block.edges.filter((e) => shows(e, active) && ids.has(e.from) && ids.has(e.to));
  const { width, height, box, ...drawn } = layoutFlow(nodes, edges, room);
  const label = (id: string) => nodes.find((n) => n.id === id)!.label;
  const summary = [
    nodes.map((n) => n.label).join(', '),
    ...edges.map((e) => `${label(e.from)} to ${label(e.to)}${e.label ? ` (${e.label})` : ''}`),
  ].join('. ');

  return (
    <div ref={frame} className="discussion-scroll discussion-surface" tabIndex={0} role="group" aria-label={block.title ?? 'Flow'}>
      <svg className="flow" role="img" aria-label={summary} width={width + 2 * EDGE} height={height + 2 * EDGE}
        viewBox={`${-EDGE} ${-EDGE} ${width + 2 * EDGE} ${height + 2 * EDGE}`}>
        <defs>
          <marker id={marker} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 10 5 0 10z" />
          </marker>
        </defs>
        {drawn.edges.map((e) => (
          <path key={e.key} className="flow-edge discussion-in" markerEnd={`url(#${marker})`} d={e.d} />
        ))}
        {drawn.nodes.map((n) => (
          <foreignObject key={n.id} className="discussion-in" x={n.x} y={n.y} width={box.w} height={box.h}>
            <div className="flow-node">{n.label}</div>
          </foreignObject>
        ))}
        {drawn.edges.map((e) => e.label && (
          <text key={e.key} className="discussion-in" x={e.x} y={e.y} dy="0.35em" textAnchor={e.anchor}>{e.label}</text>
        ))}
      </svg>
    </div>
  );
}
