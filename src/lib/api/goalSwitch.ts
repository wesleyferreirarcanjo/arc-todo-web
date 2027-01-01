/** Which projects are on goals, and the switch of one back to the old board (#arc-1346). */
import { apiRequest } from './client';

export interface ProjectState {
  projectId: string;
  organizationId: string;
  name: string;
  acronym: string;
  color: string | null;
  /** Null while the project is on the old board. */
  goalsSince: string | null;
  /** An import of the old cards is in place. */
  broughtOver: boolean;
}

/** Where an old card address leads. */
export interface CardAddress {
  taskId: string;
  displayId: string;
  organizationId: string;
  projectId: string;
  goalsSince: string | null;
  goalDisplayId: string;
  jobId: string | null;
}

export const fetchProjectStates = (): Promise<ProjectState[]> => apiRequest('/goals/projects');

export const fetchCardAddress = (card: string): Promise<CardAddress> =>
  apiRequest(`/goals/address?card=${encodeURIComponent(card)}`);

const goalsPath = (project: Pick<ProjectState, 'organizationId' | 'projectId'>) =>
  `/organizations/${encodeURIComponent(project.organizationId)}/projects/${encodeURIComponent(project.projectId)}/goals`;

export const switchGoals = (
  project: Pick<ProjectState, 'organizationId' | 'projectId'>,
  on: boolean,
): Promise<{ cardsBefore: number; goalsAfter: number }> =>
  apiRequest(`${goalsPath(project)}/switch`, { method: 'POST', body: { on } });
