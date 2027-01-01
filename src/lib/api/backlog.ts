/** The backlog calls of #arc-1327, beside `goals.ts`. */
import { apiRequest } from './client';
import type { GoalPlace, GoalSize, GoalStage } from './goals';

/** A goal as it was before a bulk change; `restore` sends it back whole, with fields this client does not know. */
export interface Before {
  id: string;
  stage: GoalStage;
  place: GoalPlace | null;
  size: GoalSize | null;
  position: number | null;
  systemId: string | null;
  updatedAt: string;
}

export type BulkAction = { place: GoalPlace } | { size: GoalSize } | { before: string | null } | 'accept' | 'plan';

export interface GoalTip {
  id: string;
  projectId: string;
  kind: 'same' | 'done' | 'split' | 'drop' | 'first' | 'group';
  goalIds: string[];
  ask: string;
  why: string;
  /** `group`: one title makes a new module; without it the first goal is the module. */
  parts?: (string | { title: string })[] | null;
}

const goalsPath = (orgId: string, projectId: string) =>
  `/organizations/${encodeURIComponent(orgId)}/projects/${encodeURIComponent(projectId)}/goals`;

export function bulkGoals(orgId: string, projectId: string, ids: string[], action: BulkAction): Promise<{ changed: Before[] }> {
  return apiRequest(`${goalsPath(orgId, projectId)}/bulk`, { method: 'POST', body: { ids, action } });
}

export function restoreGoals(orgId: string, projectId: string, rows: Before[]): Promise<{ changed: Before[] }> {
  return apiRequest(`${goalsPath(orgId, projectId)}/bulk`, {
    method: 'POST',
    body: { ids: rows.map((row) => row.id), action: 'restore', rows },
  });
}

/** The open tips of one project. */
export function fetchTips(orgId: string, projectId: string): Promise<GoalTip[]> {
  return apiRequest(`${goalsPath(orgId, projectId)}/tips`);
}

export function answerTip(
  orgId: string,
  projectId: string,
  tipId: string,
  answer: 'accept' | 'leave',
): Promise<{ changed?: Before[] }> {
  return apiRequest(`${goalsPath(orgId, projectId)}/tips/${encodeURIComponent(tipId)}/${answer}`, { method: 'POST' });
}

/** The text the person copies for the AI that sorts this backlog. */
export function fetchSortText(orgId: string, projectId: string): Promise<{ text: string }> {
  return apiRequest(`${goalsPath(orgId, projectId)}/sort-text`, { method: 'POST' });
}
