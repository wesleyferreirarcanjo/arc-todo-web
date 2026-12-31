/** The switch of a project from the old board to goals (#arc-1346), and the import before it (#arc-1312). */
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

export interface ListedCard {
  taskId: string;
  displayId: string;
  title: string;
  why: string;
}

export interface SwitchState {
  goalsSince: string | null;
  cardsBefore: number;
  goalsAfter: number;
  missing: ListedCard[];
  /** Cards a run of the import would still fill. */
  toBring: number;
  importId: string | null;
}

export interface ImportReport {
  cards: number;
  goals: number;
  jobs: number;
  archived: number;
  waitingForCheck: number;
  unclear: ListedCard[];
  unclearTotal: number;
  changed: number;
}

export const fetchProjectStates = (): Promise<ProjectState[]> => apiRequest('/goals/projects');

export const fetchCardAddress = (card: string): Promise<CardAddress> =>
  apiRequest(`/goals/address?card=${encodeURIComponent(card)}`);

const goalsPath = (project: Pick<ProjectState, 'organizationId' | 'projectId'>) =>
  `/organizations/${encodeURIComponent(project.organizationId)}/projects/${encodeURIComponent(project.projectId)}/goals`;

export const fetchSwitchState = (project: ProjectState): Promise<SwitchState> =>
  apiRequest(`${goalsPath(project)}/switch`);

export const switchGoals = (
  project: Pick<ProjectState, 'organizationId' | 'projectId'>,
  on: boolean,
): Promise<{ cardsBefore: number; goalsAfter: number }> =>
  apiRequest(`${goalsPath(project)}/switch`, { method: 'POST', body: { on } });

export const previewImport = (project: ProjectState): Promise<ImportReport> =>
  apiRequest(`${goalsPath(project)}/import/preview`, { method: 'POST' });

export const runImport = (project: ProjectState): Promise<ImportReport> =>
  apiRequest(`${goalsPath(project)}/import`, { method: 'POST' });

export const undoImport = (project: ProjectState, importId: string): Promise<{ restored: number; kept: number }> =>
  apiRequest(`${goalsPath(project)}/import/${encodeURIComponent(importId)}/undo`, { method: 'POST' });
