import type { GoalCard, GoalProjectSummary } from '../api/goals';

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

/** The summary with the goals the live stream sent since it was read. */
export function applyLive(rows: GoalProjectSummary[], goals: Iterable<GoalCard>): GoalProjectSummary[] {
  const byProject = new Map<string, GoalCard[]>();
  for (const goal of goals) byProject.set(goal.projectId, [...(byProject.get(goal.projectId) ?? []), goal]);
  return rows.map((row) => {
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
