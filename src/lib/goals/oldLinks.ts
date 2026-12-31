/** Old addresses of the board, kept working after a project moves to goals. */
import { ApiError } from '../api/client';
import type { CardAddress, ProjectState } from '../api/goalSwitch';

/** The API has the same function in `src/goals/goal-address.util.ts`. */
export const goalAddress = (displayId: string) => `/goals?goal=${displayId.replace(/^#/, '').toLowerCase()}`;

export type BoardTarget = { kind: 'goals'; to: string } | { kind: 'board' } | { kind: 'gone' };

/** What `/board` shows for an address. A read that fails leaves the old board, which shows its own error. */
export async function boardTarget(
  params: URLSearchParams,
  states: () => Promise<ProjectState[]>,
  address: (card: string) => Promise<CardAddress>,
): Promise<BoardTarget> {
  const card = params.get('task');
  try {
    if (card) {
      const found = await address(card);
      if (!found.goalsSince) return { kind: 'board' };
      const job = found.jobId ? `&job=${encodeURIComponent(found.jobId)}` : '';
      return { kind: 'goals', to: goalAddress(found.goalDisplayId) + job };
    }
    const all = await states();
    const projectId = params.get('projectId');
    if (projectId) {
      const project = all.find((row) => row.projectId === projectId);
      return project?.goalsSince
        ? { kind: 'goals', to: `/goals?project=${project.acronym.toLowerCase()}` }
        : { kind: 'board' };
    }
    if (params.has('old') || !all.some((row) => row.goalsSince)) return { kind: 'board' };
    return { kind: 'goals', to: '/goals' };
  } catch (error) {
    console.error('Could not tell where this address leads', error);
    // Deleted, or in a project this person cannot read.
    return card && error instanceof ApiError && [400, 403, 404].includes(error.status)
      ? { kind: 'gone' }
      : { kind: 'board' };
  }
}
