import type { GoalCard } from '../api/goals';

/** One project after the other, decide before approve inside a project. */
export function orderNeeds<T extends Pick<GoalCard, 'projectId' | 'need'>>(needs: T[]): T[] {
  const projects = [...new Set(needs.map((goal) => goal.projectId))];
  const rank = (goal: T) => projects.indexOf(goal.projectId) * 2 + (goal.need?.kind === 'approve' ? 1 : 0);
  return [...needs].sort((a, b) => rank(a) - rank(b));
}
