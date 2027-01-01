import type { GoalCard, GoalProjectSummary, GoalStage, GoalSystem } from '../api/goals';

/** The goals that need the person come first; the rest keep their order. */
export function needFirst<T extends { need: unknown }>(goals: T[]): T[] {
  return [...goals.filter((goal) => goal.need), ...goals.filter((goal) => !goal.need)];
}

function rank(row: GoalProjectSummary): number {
  if (row.needs.length) return -row.needs.length;
  if (row.blocks.some((block) => block.stage === 'running')) return 1;
  return row.blocks.some((block) => block.stage === 'ready') ? 2 : 3;
}

/** Needs the person, then running, then ready, then the rest. */
export function orderProjects(rows: GoalProjectSummary[]): GoalProjectSummary[] {
  return [...rows].sort((a, b) => rank(a) - rank(b));
}

/** Replace the entry with the same id where it is, add it at the end, or remove it. */
function upsert<T extends { id: string }>(list: T[], id: string, next: T | null): T[] {
  const at = list.findIndex((item) => item.id === id);
  if (at < 0) return next ? [...list, next] : list;
  return next ? list.map((item, i) => (i === at ? next : item)) : list.filter((_, i) => i !== at);
}

/** The summary with the goals the live stream sent since it was read, without those it took away. */
export function applyLive(
  rows: GoalProjectSummary[],
  goals: Iterable<GoalCard>,
  gone: ReadonlySet<string> = new Set(),
): GoalProjectSummary[] {
  const byProject = new Map<string, GoalCard[]>();
  for (const goal of goals) byProject.set(goal.projectId, [...(byProject.get(goal.projectId) ?? []), goal]);
  return rows.map((given) => {
    const left = given.blocks.filter((block) => gone.has(block.id));
    const row = left.length
      ? {
          ...given,
          blocks: given.blocks.filter((block) => !gone.has(block.id)),
          needs: given.needs.filter((goal) => !gone.has(goal.id)),
          ready: Math.max(0, given.ready - left.filter((block) => block.stage === 'ready').length),
        }
      : given;
    const changed = byProject.get(row.projectId);
    if (!changed) return row;
    let { blocks, needs, ready } = row;
    for (const goal of changed) {
      const gone = goal.place === 'dropped';
      const before = blocks.find((block) => block.id === goal.id)?.stage;
      const after = gone ? undefined : goal.stage;
      if (before === 'ready' && after !== 'ready') ready -= 1;
      else if (before !== 'ready' && after === 'ready' && goal.canStart) ready += 1;
      blocks = upsert(
        blocks,
        goal.id,
        gone ? null : { id: goal.id, stage: goal.stage, need: goal.need?.kind ?? null, kind: goal.kind },
      );
      needs = upsert(needs, goal.id, !gone && goal.need ? goal : null);
    }
    return { ...row, blocks, needs, ready: Math.max(0, ready) };
  });
}

/** The `goal` value of the address: the number inside its project, `arc-1317` outside. */
export function goalRef(goal: Pick<GoalCard, 'displayId'>, project: string | null): string {
  const id = goal.displayId.replace(/^#/, '').toLowerCase();
  const cut = id.lastIndexOf('-');
  return project && id.slice(0, cut) === project.toLowerCase() ? id.slice(cut + 1) : id;
}

/* The board (#arc-1318). */

export const BOARD_STAGES: { id: GoalStage; label: string }[] = [
  { id: 'backlog', label: 'Backlog' },
  { id: 'discuss', label: 'Discuss' },
  { id: 'ready', label: 'Ready' },
  { id: 'running', label: 'Running' },
  { id: 'done', label: 'Done' },
];

export interface BoardRow {
  /** Null for the goals without a feature. */
  feature: GoalSystem | null;
  shared: boolean;
  cells: Record<GoalStage, GoalCard[]>;
}

const emptyCells = (): Record<GoalStage, GoalCard[]> => ({ backlog: [], discuss: [], ready: [], running: [], done: [] });

/**
 * The rows of one system: the shared part first, then each feature (with or without goals), and
 * "Not placed yet" last, only when it has goals. `goals` are the goals of that system.
 */
export function rowsOf(goals: GoalCard[], features: GoalSystem[]): BoardRow[] {
  const rows: BoardRow[] = [...features]
    .sort((a, b) => Number(!!b.shared) - Number(!!a.shared))
    .map((feature) => ({ feature, shared: !!feature.shared, cells: emptyCells() }));
  const byId = new Map(rows.map((row) => [row.feature!.id, row]));
  const loose: BoardRow = { feature: null, shared: false, cells: emptyCells() };
  for (const goal of needFirst(goals)) {
    ((goal.featureId && byId.get(goal.featureId)) || loose).cells[goal.stage].push(goal);
  }
  return Object.values(loose.cells).some((cell) => cell.length) ? [...rows, loose] : rows;
}

/** A dropped idea is nowhere on the board. */
export const onBoard = (goal: GoalCard) => !(goal.stage === 'backlog' && goal.place === 'dropped');

/**
 * The cards a column shows at first: what needs the person always, then up to `most` in all.
 * The backlog shows only its top (next, or not sorted yet); the rest is in the backlog view.
 */
export function firstCards(goals: GoalCard[], stage: GoalStage, most: number): GoalCard[] {
  const ordered = needFirst(goals);
  const top = stage === 'backlog' ? ordered.filter((g) => g.need || g.place === 'next' || !g.place) : ordered;
  return top.slice(0, Math.max(most, ordered.filter((g) => g.need).length));
}
