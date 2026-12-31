import type { GoalCard, GoalStage, GoalSystem } from '../api/goals';

export const BOARD_STAGES: { id: GoalStage; label: string }[] = [
  { id: 'backlog', label: 'Backlog' },
  { id: 'discuss', label: 'Discuss' },
  { id: 'ready', label: 'Ready' },
  { id: 'running', label: 'Running' },
  { id: 'done', label: 'Done' },
];

/** What needs the person goes to the top of its column; the rest keeps its order. */
export function needFirst<T extends Pick<GoalCard, 'need'>>(goals: T[]): T[] {
  return [...goals].sort((a, b) => Number(!!b.need) - Number(!!a.need));
}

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
