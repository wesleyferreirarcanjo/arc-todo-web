/** The calls of the plan page (#arc-1335), beside `goals.ts`. */
import { apiRequest } from './client';
import type { GoalSystem, Rule } from './goals';

const projectPath = (orgId: string, projectId: string) =>
  `/organizations/${encodeURIComponent(orgId)}/projects/${encodeURIComponent(projectId)}`;
const systemPath = (orgId: string, projectId: string, systemId: string) =>
  `${projectPath(orgId, projectId)}/systems/${encodeURIComponent(systemId)}`;
const needPath = (orgId: string, projectId: string, goalId: string, needId: string) =>
  `${projectPath(orgId, projectId)}/goals/${encodeURIComponent(goalId)}/needs/${encodeURIComponent(needId)}`;

export function createFeature(orgId: string, projectId: string, systemId: string, name: string): Promise<GoalSystem> {
  return apiRequest(`${projectPath(orgId, projectId)}/systems`, {
    method: 'POST',
    body: { name, parentId: systemId },
  });
}

export function fetchRules(orgId: string, projectId: string): Promise<Rule[]> {
  return apiRequest(`${projectPath(orgId, projectId)}/rules`);
}

export function answerNeed(
  orgId: string, projectId: string, goalId: string, needId: string, optionId: string,
): Promise<unknown> {
  return apiRequest(`${needPath(orgId, projectId, goalId, needId)}/answer`, { method: 'POST', body: { optionId } });
}

export function undoNeed(orgId: string, projectId: string, goalId: string, needId: string): Promise<unknown> {
  return apiRequest(`${needPath(orgId, projectId, goalId, needId)}/undo`, { method: 'POST' });
}

/** Answers every open question with its recommendation in one transaction. */
export function answerAll(orgId: string, projectId: string, systemId: string): Promise<{ needIds: string[] }> {
  return apiRequest(`${systemPath(orgId, projectId, systemId)}/answer-all`, { method: 'POST' });
}

export function fetchPlanText(orgId: string, projectId: string, systemId: string): Promise<{ text: string }> {
  return apiRequest(`${systemPath(orgId, projectId, systemId)}/plan-text`, { method: 'POST' });
}
