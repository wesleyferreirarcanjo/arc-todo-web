/** The goals of a project as a map: systems, their features, and what waits for what. */
import type { GoalCard, GoalSystem } from '../api/goals';

export interface MapRow {
  /** Null for goals without a feature. */
  feature: GoalSystem | null;
  /** Goals joined by arrows, by how many goals come before them. Every row of a system has the same columns. */
  steps: GoalCard[][];
  /** Goals that wait for nothing here. */
  loose: GoalCard[];
}

export interface MapArea {
  /** Null for goals without a system. */
  system: GoalSystem | null;
  rows: MapRow[];
  links: { from: string; to: string }[];
  goals: GoalCard[];
}

const ORDER = { running: 1, ready: 2, discuss: 3, backlog: 4, done: 5 } as const;
const rank = (goal: GoalCard) => (goal.need ? 0 : ORDER[goal.stage]);

function area(system: GoalSystem | null, goals: GoalCard[], features: GoalSystem[]): MapArea {
  const byNumber = new Map(goals.map((goal) => [goal.displayId, goal]));
  const links = goals.flatMap((goal) =>
    goal.waitsFor.flatMap((number) => {
      const from = byNumber.get(number);
      return from && from !== goal ? [{ from: from.id, to: goal.id }] : [];
    }),
  );
  const joined = new Set(links.flatMap((link) => [link.from, link.to]));
  const depth = new Map([...joined].map((id) => [id, 0]));
  // Bounded, so goals that wait for each other do not go round for ever.
  for (let pass = 1; pass < joined.size; pass += 1) {
    for (const { from, to } of links) depth.set(to, Math.min(joined.size - 1, Math.max(depth.get(to)!, depth.get(from)! + 1)));
  }
  const columns = joined.size ? Math.max(...depth.values()) + 1 : 0;
  const ordered = [...goals].sort((a, b) => rank(a) - rank(b));
  const row = (feature: GoalSystem | null): MapRow => {
    const own = ordered.filter((goal) => (features.find((f) => f.id === goal.featureId) ?? null) === feature);
    return {
      feature,
      steps: Array.from({ length: own.some((goal) => joined.has(goal.id)) ? columns : 0 }, (_, at) =>
        own.filter((goal) => depth.get(goal.id) === at)),
      loose: own.filter((goal) => !joined.has(goal.id)),
    };
  };
  const rows = [...[...features].sort((a, b) => Number(!!b.shared) - Number(!!a.shared)), null]
    .map(row)
    .filter((r) => r.loose.length || r.steps.length);
  return { system, rows, links, goals };
}

export function mapOf(goals: GoalCard[], systems: GoalSystem[]): MapArea[] {
  const tops = systems.filter((row) => !row.parentId);
  return [...tops, null]
    .map((system) =>
      area(
        system,
        goals.filter((goal) => (tops.find((top) => top.id === goal.systemId) ?? null) === system),
        system ? systems.filter((row) => row.parentId === system.id) : [],
      ),
    )
    .filter((part) => part.goals.length);
}
