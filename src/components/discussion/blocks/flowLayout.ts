/** Places the boxes and arrows of a flow: down the page, or across it when that fits. */
import type { FlowEdge, FlowNode } from '../../../lib/api/discussions';

const GAP = 44;
const ASIDE = 16;
const LANE = 26;
/** ponytail: text is measured by its length; a canvas measure would replace this if labels ever collide. */
const textWidth = (text = '') => text.length * 6.6;

type Point = [number, number];
export interface PlacedEdge { key: string; d: string; label?: string; x: number; y: number; anchor: 'middle' | 'start' }
export interface FlowLayout {
  width: number; height: number; box: { w: number; h: number };
  nodes: (FlowNode & { x: number; y: number })[];
  edges: PlacedEdge[];
}

/** Arrows that close a loop, found by walking from the first boxes. */
function loops(nodes: FlowNode[], edges: FlowEdge[]) {
  const back = new Set<FlowEdge>();
  const state = new Map<string, 'open' | 'done'>();
  function walk(id: string) {
    state.set(id, 'open');
    for (const edge of edges) {
      if (edge.from !== id) continue;
      if (state.get(edge.to) === 'open') back.add(edge);
      else if (!state.has(edge.to)) walk(edge.to);
    }
    state.set(id, 'done');
  }
  const entered = new Set(edges.map((e) => e.to));
  for (const node of [...nodes.filter((n) => !entered.has(n.id)), ...nodes]) if (!state.has(node.id)) walk(node.id);
  return back;
}

function rowsOf(nodes: FlowNode[], edges: FlowEdge[]) {
  const depth = new Map(nodes.map((n) => [n.id, 0]));
  for (let pass = 1; pass < nodes.length; pass += 1) {
    for (const e of edges) depth.set(e.to, Math.max(depth.get(e.to)!, depth.get(e.from)! + 1));
  }
  const rows: FlowNode[][] = [];
  for (const node of nodes) (rows[depth.get(node.id)!] ??= []).push(node);
  return rows;
}

/** Straight lines with round corners. */
function bend(points: Point[]) {
  let d = `M${points[0]}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [before, at, after] = [points[i - 1], points[i], points[i + 1]];
    const toward = ([x, y]: Point): Point => {
      const length = Math.hypot(x - at[0], y - at[1]) || 1;
      const step = Math.min(10, length / 2) / length;
      return [at[0] + (x - at[0]) * step, at[1] + (y - at[1]) * step];
    };
    d += `L${toward(before)}Q${at} ${toward(after)}`;
  }
  return `${d}L${points[points.length - 1]}`;
}

function place(nodes: FlowNode[], edges: FlowEdge[], across: boolean, room: number): FlowLayout {
  const back = loops(nodes, edges);
  const rows = rowsOf(nodes, edges.filter((e) => !back.has(e)));
  // A box with an arrow round the side stands last in its row, so that arrow passes no neighbour.
  const depth = new Map(rows.flatMap((row, r) => row.map((n) => [n.id, r] as const)));
  const aside = edges.filter((e) => back.has(e) || depth.get(e.to)! - depth.get(e.from)! > 1);
  const turns = (n: FlowNode) => Number(aside.some((e) => e.from === n.id || e.to === n.id));
  rows.forEach((row) => row.sort((a, b) => turns(a) - turns(b)));
  const spot = new Map(rows.flatMap((row, r) => row.map((n, i) => [n.id, { r, i, last: i === row.length - 1 }] as const)));
  const most = Math.max(1, ...rows.map((row) => row.length));

  const sideRoom = aside.length
    ? (across ? aside.length * LANE + 8 : Math.max(...aside.map((e, i) => (i + 1) * LANE + 8 + textWidth(e.label))))
    : 0;
  const w = across ? 148 : Math.min(240, Math.max(92, (room - sideRoom - (most - 1) * ASIDE) / most));
  const lines = Math.max(...nodes.map((n) => Math.ceil((n.label.length * 9) / (w - 20))));
  const h = Math.max(44, lines * 18 + 18);
  // "along" is the way the flow reads, "over" is the way boxes of one row sit.
  const [along, over] = across ? [w, h] : [h, w];
  const near = edges.filter((e) => !aside.includes(e));
  const gap = across ? Math.max(GAP, ...near.map((e) => textWidth(e.label) + 28)) : GAP;
  const span = most * (over + ASIDE) - ASIDE;
  const at = (id: string) => {
    const { r, i, last } = spot.get(id)!;
    const used = rows[r].length * (over + ASIDE) - ASIDE;
    return { a: r * (along + gap), o: (span - used) / 2 + i * (over + ASIDE), last };
  };
  const point = (a: number, o: number): Point => (across ? [a, o] : [o, a]);

  const placed = edges.map((e): PlacedEdge => {
    const from = at(e.from);
    const to = at(e.to);
    const key = `${e.from}>${e.to}`;
    const lane = aside.indexOf(e);
    if (lane < 0) {
      const start = point(from.a + along, from.o + over / 2);
      const end = point(to.a, to.o + over / 2);
      const middle = from.a + along + (to.a - from.a - along) / 2;
      const [x, y] = point(middle, (from.o + to.o + over) / 2);
      return { key, label: e.label, x, y, anchor: 'middle', d: `M${start}C${point(middle, from.o + over / 2)} ${point(middle, to.o + over / 2)} ${end}` };
    }
    // Loops and jumps go round the side, so no line crosses a box.
    const out = span + (lane + 1) * LANE;
    const leave = from.a + along / 2 + 8;
    const enter = to.a + along / 2 - 8;
    const under = from.a + along + 12;
    const above = to.a - 14;
    const head: Point[] = from.last ? [point(leave, from.o + over), point(leave, out)]
      : [point(from.a + along, from.o + over / 2 + 12), point(under, from.o + over / 2 + 12), point(under, out)];
    const tail: Point[] = to.last ? [point(enter, out), point(enter, to.o + over)]
      : [point(above, out), point(above, to.o + over / 2 + 12), point(to.a, to.o + over / 2 + 12)];
    const [x, y] = point((from.a + to.a + along) / 2, out);
    return { key, label: e.label, d: bend([...head, ...tail]), ...(across ? { x, y, anchor: 'middle' as const } : { x: x + 8, y, anchor: 'start' as const }) };
  });

  const length = rows.length * (along + gap) - gap;
  // A box entered from above in the first row needs the room of that turn.
  const [width, height] = across ? [length, span + sideRoom] : [span + sideRoom, length];
  return {
    width, height, box: { w, h }, edges: placed,
    nodes: nodes.map((n) => {
      const { a, o } = at(n.id);
      const [x, y] = point(a, o);
      return { ...n, x, y };
    }),
  };
}

export function layoutFlow(nodes: FlowNode[], edges: FlowEdge[], room: number): FlowLayout {
  if (!nodes.length) return { width: 0, height: 0, box: { w: 0, h: 0 }, nodes: [], edges: [] };
  const across = place(nodes, edges, true, room);
  return across.width <= room ? across : place(nodes, edges, false, room);
}
