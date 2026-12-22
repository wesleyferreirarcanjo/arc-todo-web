import type { WorkflowSummary } from './library';
import type { MapState, WorkflowMap } from './map';

type Group = WorkflowMap['groups'][number];
type Member = { workflowId: string; screenId: string; stepIds: string[] };

/** One screen on the map. Recorded visits can split a screen into several states; they share one card. */
export interface MapCard {
  id: string;
  title: string;
  action: string;
  states: MapState[];
  members: Member[];
}
export interface MapArea {
  name: string;
  cards: MapCard[];
  workflowIds: string[];
}
export interface MapLink { from: string; to: string; workflowIds?: string[] }

const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => w.replace(/s$/, ''));
const isId = (part: string) => /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(part) || /^\d+$/.test(part);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const oneOf = (plural: string) => {
  const name = plural.replace(/s$/, '');
  return 'Open ' + (/^[aeiou]/.test(name) ? 'an ' : 'a ') + name;
};

/** "navigate https://site/diagrams" reads as "Open /diagrams"; other actions keep their target. */
export function actionLabel(action: string, target: string) {
  if (action !== 'navigate') return capital(action) + ' ' + target;
  if (!URL.canParse(target, 'http://local')) return 'Open ' + target;
  const url = new URL(target, 'http://local');
  const parts = url.pathname.split('/').filter(Boolean);
  const [key, value] = [...url.searchParams][0] ?? [];
  if (key) return /^[a-z]+$/i.test(value) ? 'Open ' + capital(value) : oneOf(key);
  const last = parts.length - 1;
  if (last > 0 && isId(parts[last])) return parts[last - 1] === 'projects' ? 'Open the project' : oneOf(parts[last - 1]);
  if (parts[last - 2] === 'projects' && isId(parts[last - 1])) return 'Open the project';
  return 'Open ' + url.pathname;
}

function cardAction(states: MapState[]) {
  const all = states.flatMap(s => s.actions ?? []);
  const opens = all.filter(a => a.startsWith('navigate '));
  // A shared screen also lists where its workflows go next, so prefer the address its own title names.
  const title = words(states[0]?.title ?? '');
  const first = opens.find(a => words(a).some(w => title.includes(w))) ?? opens[0] ?? all[0];
  if (!first) return '';
  const space = first.indexOf(' ');
  return actionLabel(first.slice(0, space), first.slice(space + 1));
}

/** Groups the project's screens by workflow module. A shared screen goes to the module its title names. */
export function buildAreas(map: WorkflowMap) {
  const cards = new Map<string, MapCard>();
  const cardOf = new Map<string, string>();
  const only = map.groups.length === 1 ? map.groups[0].workflowId : undefined;
  for (const state of map.states) {
    let card = cards.get(state.title);
    if (!card) cards.set(state.title, card = { id: state.id, title: state.title, action: '', states: [], members: [] });
    card.states.push(state);
    cardOf.set(state.id, card.id);
    const members = state.members ?? (only ? [{ workflowId: only, screenId: state.screenId, stepIds: state.stepIds ?? [] }] : []);
    for (const m of members) {
      const known = card.members.find(k => k.workflowId === m.workflowId);
      if (known) known.stepIds = [...new Set([...known.stepIds, ...m.stepIds])];
      else card.members.push({ ...m });
    }
  }

  const byModule = new Map<string, { cards: MapCard[]; groups: Group[] }>();
  for (const group of map.groups) {
    const name = group.module || 'Other';
    if (!byModule.has(name)) byModule.set(name, { cards: [], groups: [] });
    byModule.get(name)!.groups.push(group);
  }
  const moduleOf = new Map(map.groups.map(g => [g.workflowId, g.module || 'Other']));
  for (const card of cards.values()) {
    card.action = cardAction(card.states);
    const title = words(card.title);
    const steps = new Map<string, number>();
    for (const m of card.members) {
      const name = moduleOf.get(m.workflowId);
      if (name) steps.set(name, (steps.get(name) ?? 0) + m.stepIds.length);
    }
    // The earliest module word wins: "New diagram form" belongs to Diagrams before Forms.
    const place = (name: string) => {
      const found = words(name).map(w => title.indexOf(w)).filter(i => i >= 0);
      return found.length ? Math.min(...found) : title.length;
    };
    const [home] = [...steps].sort(([a, m], [b, n]) => place(a) - place(b) || n - m)[0] ?? [map.groups[0]?.module || 'Other'];
    byModule.get(home)?.cards.push(card);
  }

  const areas: MapArea[] = [];
  for (const [name, { cards: own, groups }] of byModule) {
    const workflowIds = groups.map(g => g.workflowId);
    // A workflow whose screens all live in other areas still needs a way in.
    const visible = new Set(own.flatMap(c => c.members.map(m => m.workflowId)));
    for (const g of groups) if (!visible.has(g.workflowId)) {
      const stepIds = [...cards.values()].flatMap(c => c.members.filter(m => m.workflowId === g.workflowId).flatMap(m => m.stepIds));
      own.push({
        id: 'workflow:' + g.workflowId, title: g.title, states: [],
        action: stepIds.length === 1 ? '1 step' : stepIds.length + ' steps',
        members: [{ workflowId: g.workflowId, screenId: '', stepIds }],
      });
    }
    // "Diagrams and wireframes" reads better as two areas, but only when every screen names its half.
    const parts = name.split(/ and | & /);
    const half = (card: MapCard) => parts.findIndex(part => words(part).some(w => words(card.title).includes(w)));
    if (parts.length > 1 && own.every(c => half(c) >= 0) && new Set(own.map(half)).size === parts.length)
      parts.forEach((part, i) => areas.push({ name: capital(part), cards: own.filter(c => half(c) === i), workflowIds }));
    else areas.push({ name, cards: own, workflowIds });
  }
  areas.sort((a, b) => b.cards.length - a.cards.length || a.name.localeCompare(b.name));

  const links = new Map<string, MapLink>();
  for (const edge of map.edges) {
    const from = cardOf.get(edge.from), to = cardOf.get(edge.to);
    if (!from || !to || from === to) continue;
    const key = from + '>' + to;
    const link = links.get(key);
    if (link) link.workflowIds = [...new Set([...link.workflowIds ?? [], ...edge.workflowIds ?? []])];
    else links.set(key, { from, to, workflowIds: edge.workflowIds });
  }
  return { areas, links: [...links.values()], cardOf };
}

export interface Placed { card: MapCard; col: number; row: number; depth: number; parent?: string; workflowIds?: string[] }

/**
 * Reads left to right: the main path stays on one row, forks drop below it, and a long path wraps.
 * ponytail: a card is drawn under its first parent only, so return links and second routes have no arrow.
 */
export function layoutArea(cards: MapCard[], links: MapLink[], columns: number) {
  const byId = new Map(cards.map(c => [c.id, c]));
  const inside = links.filter(l => byId.has(l.from) && byId.has(l.to));
  const has = new Set(inside.map(l => l.from + '>' + l.to));
  const placed = new Map<string, Placed>();
  let lastRow = -1;
  function place(id: string, col: number, row: number, depth: number, link?: MapLink) {
    if (col >= columns) { col = 0; row = lastRow + 1; }
    placed.set(id, { card: byId.get(id)!, col, row, depth, parent: link?.from, workflowIds: link?.workflowIds });
    lastRow = Math.max(lastRow, row);
    // Forms that lead straight back (New → Cancel) hang below the path that goes on.
    const next = inside.filter(l => l.from === id)
      .sort((a, b) => +has.has(a.to + '>' + id) - +has.has(b.to + '>' + id));
    let first = true;
    for (const l of next) {
      if (placed.has(l.to)) continue;
      place(l.to, col + 1, first ? row : lastRow + 1, depth + 1, l);
      first = false;
    }
  }
  const targets = new Set(inside.filter(l => !has.has(l.to + '>' + l.from)).map(l => l.to));
  const linked = new Set(inside.flatMap(l => [l.from, l.to]));
  const roots = [...cards.filter(c => linked.has(c.id) && !targets.has(c.id)), ...cards.filter(c => linked.has(c.id))];
  for (const { id } of roots) if (!placed.has(id)) place(id, 0, lastRow + 1, 0);
  // Standalone screens share rows instead of taking one each.
  let col = columns;
  for (const card of cards) {
    if (placed.has(card.id)) continue;
    if (col >= columns) { col = 0; lastRow++; }
    placed.set(card.id, { card, col: col++, row: lastRow, depth: 0 });
  }
  const all = [...placed.values()];
  return { placed: all, columns: Math.max(1, ...all.map(p => p.col + 1)), rows: lastRow + 1 };
}

export type Tone = 'success' | 'danger' | 'warning' | 'info' | 'neutral';
export const resultLabels: Record<string, [label: string, tone: Tone]> = {
  passed: ['Passed', 'success'],
  blocked: ['Stopped', 'warning'],
  failed: ['Failed', 'danger'],
  running: ['Running', 'info'],
  none: ['Not run', 'neutral'],
};
export const resultKey = (row?: Pick<WorkflowSummary, 'lastResult'>) => row?.lastResult || 'none';

/** The one line an area header needs: what is wrong or moving first, then progress. */
export function areaStatus(workflowIds: string[], summaries: Map<string, WorkflowSummary>): [string, Tone] {
  const keys = workflowIds.map(id => resultKey(summaries.get(id)));
  for (const key of ['failed', 'blocked', 'running']) {
    const count = keys.filter(k => k === key).length;
    if (count) return [count + ' ' + resultLabels[key][0].toLowerCase(), resultLabels[key][1]];
  }
  const passed = keys.filter(k => k === 'passed').length;
  if (!passed) return resultLabels.none;
  return passed === keys.length ? resultLabels.passed : [passed + ' of ' + keys.length + ' passed', 'neutral'];
}

/** Marks the screen each unfinished or broken latest run ended on. */
export function runMarks(map: WorkflowMap, cardOf: Map<string, string>, summaries: Map<string, WorkflowSummary>) {
  const marks = new Map<string, [string, Tone]>();
  for (const group of map.groups) {
    const row = summaries.get(group.workflowId);
    const key = resultKey(row);
    if (key !== 'running' && key !== 'blocked' && key !== 'failed') continue;
    let at = group.entryId, order = -1;
    for (const state of map.states) for (const visit of state.visits ?? [])
      if (visit.runId === row!.lastRunId && visit.order > order) { at = state.id; order = visit.order; }
    const card = cardOf.get(at);
    const [label, tone] = resultLabels[key];
    if (card) marks.set(card, [key === 'running' ? label : label + ' here', tone]);
  }
  return marks;
}
