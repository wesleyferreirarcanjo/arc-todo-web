/** The calls of the plan page (#arc-1335), beside `goals.ts`. */
import { apiRequest } from './client';
import type { Goal, GoalCard, Rule } from './goals';

/** A row of `GET …/systems`: a system, or with `parentId` a feature of one. */
export interface PlanSystem {
  id: string;
  name: string;
  parentId?: string | null;
  shared?: boolean;
  features?: PlanSystem[];
}

const projectPath = (orgId: string, projectId: string) =>
  `/organizations/${encodeURIComponent(orgId)}/projects/${encodeURIComponent(projectId)}`;
const systemPath = (orgId: string, projectId: string, systemId: string) =>
  `${projectPath(orgId, projectId)}/systems/${encodeURIComponent(systemId)}`;
const needPath = (orgId: string, projectId: string, needId: string) =>
  `${projectPath(orgId, projectId)}/needs/${encodeURIComponent(needId)}`;

/** Flat rows: features nested under their system come out beside it, with its id as `parentId`. */
export async function fetchPlanSystems(orgId: string, projectId: string): Promise<PlanSystem[]> {
  const rows = await apiRequest<PlanSystem[]>(`${projectPath(orgId, projectId)}/systems`);
  const flat = rows.flatMap((row) => [row, ...(row.features ?? []).map((f) => ({ ...f, parentId: row.id }))]);
  return [...new Map(flat.map((row) => [row.id, row])).values()];
}

export function createFeature(orgId: string, projectId: string, systemId: string, name: string): Promise<PlanSystem> {
  return apiRequest(`${projectPath(orgId, projectId)}/systems`, {
    method: 'POST',
    body: { name, parentId: systemId },
  });
}

export function createDiscussGoals(
  orgId: string,
  projectId: string,
  items: { title: string; systemId: string; featureId: string; stage: 'discuss' }[],
): Promise<{ items: GoalCard[] }> {
  return apiRequest(`${projectPath(orgId, projectId)}/goals`, { method: 'POST', body: { items } });
}

export function moveToReady(orgId: string, projectId: string, goalId: string, after?: string[]): Promise<Goal> {
  return apiRequest(`${projectPath(orgId, projectId)}/goals/${encodeURIComponent(goalId)}`, {
    method: 'PATCH',
    body: { stage: 'ready', after },
  });
}

export function fetchRules(orgId: string, projectId: string): Promise<Rule[]> {
  return apiRequest(`${projectPath(orgId, projectId)}/rules`);
}

export function answerNeed(orgId: string, projectId: string, needId: string, optionId: string): Promise<unknown> {
  return apiRequest(`${needPath(orgId, projectId, needId)}/answer`, { method: 'POST', body: { optionId } });
}

export function undoNeed(orgId: string, projectId: string, needId: string): Promise<unknown> {
  return apiRequest(`${needPath(orgId, projectId, needId)}/undo`, { method: 'POST' });
}

/** Answers every open question with its recommendation in one transaction. */
export function answerAll(orgId: string, projectId: string, systemId: string): Promise<{ needIds: string[] }> {
  return apiRequest(`${systemPath(orgId, projectId, systemId)}/answer-all`, { method: 'POST' });
}

export function fetchPlanText(orgId: string, projectId: string, systemId: string): Promise<{ text: string }> {
  return apiRequest(`${systemPath(orgId, projectId, systemId)}/plan-text`, { method: 'POST' });
}
